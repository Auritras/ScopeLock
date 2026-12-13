// The brief as an editable Word file (.docx), for attaching the agreed scope to a contract. Built in the browser from
// the same fields as the printed brief: every agreed line with where the client said it, "To be confirmed" for the
// rest, and sign-off lines. Google Docs opens it too (upload it, or File → Open). The library loads only when used.
import { TBC, byYou, clientValue, once, partlyText } from './quote.js'

// What goes in the file, as plain data (tested without building a document).
export function briefRows(fields) {
  return fields.map((f) => {
    const value = f.value.trim()
    const mine = byYou(f)
    const notes = []
    if (!value && f.partial) notes.push(partlyText(f.partial))
    if (f.earlier) notes.push(`Earlier the client said: ${f.earlier}`)
    if (f.was && f.was !== value) notes.push(`Changed by the client. Before: ${f.was}`)
    if (mine === 'added') notes.push('Added by the freelancer: not in the client’s messages')
    if (mine === 'edited') notes.push(`Worded by the freelancer. The client’s answer: ${clientValue(f)}`)
    if (mine !== 'added') {
      for (const s of once(f.sources)) notes.push(`Client’s request: “${s}”${value || f.partial ? '' : ', not settled yet'}`)
      f.replies.forEach((s, j) => notes.push(`Client’s ${f.vias?.[j] || 'reply'}: “${s}”${value || f.partial ? '' : ', not settled yet'}`))
    }
    return { label: f.label, value: value || TBC, open: !value, notes }
  })
}

export async function briefDocx({ title, label, date, fields, checklist = [], openLines = [], questions = [], request = '', replies = [] }) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = await import('docx')
  const rows = briefRows(fields.filter((f) => f.decision !== 'other' || f.value.trim()))
  const left = rows.filter((r) => r.open).length
  const p = (text, o = {}) => new Paragraph({ spacing: { after: 80 }, ...o, children: [new TextRun({ text, ...(o.run || {}) })] })
  const h = (text) => new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 100 } })
  const quoted = (text) => text.split('\n').map((l) => p(l || ' ', { indent: { left: 360 }, run: { italics: true } }))
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' }
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: rows.map((r) => new TableRow({ children: [
      new TableCell({ width: { size: 28, type: WidthType.PERCENTAGE }, children: [p(r.label, { run: { bold: true } })] }),
      new TableCell({ width: { size: 72, type: WidthType.PERCENTAGE }, children: [
        p(r.value, { run: r.open ? { color: 'B8261A' } : { bold: true } }),
        ...r.notes.map((n) => p(n, { run: { size: 18, color: '666666' } })),
      ] }),
    ] })),
  })
  const doc = new Document({
    creator: 'ScopeLock', title: `Project brief: ${title}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ children: [
      p(`Project brief · ${label}`, { run: { color: '666666' } }),
      new Paragraph({ text: title, heading: HeadingLevel.HEADING_1 }),
      p(`${date} · ${left ? `${left} to be confirmed` : 'Ready to start'}`, { run: { bold: true, color: left ? 'B8261A' : '0F372B' } }),
      p(`Drafted with ScopeLock. Every agreed line quotes the client; “${TBC}” means the client has not said yet.`, { run: { size: 18, color: '666666' } }),
      table,
      ...(checklist.length || openLines.length ? [h('Deliverables'), ...checklist.map((c) => p(`☐ ${c}`)), ...openLines.map((c) => p(`☐ ${c}`, { run: { italics: true } }))] : []),
      ...(questions.length ? [h('Still to ask the client'), ...questions.map((q, i) => p(`${i + 1}. ${q}`))] : []),
      h('The client’s request'), ...quoted(request),
      ...replies.flatMap((r, i) => [h(`The client’s reply ${i + 1}`), ...quoted(r)]),
      h('Agreed by'),
      p('Client: ______________________________    Date: ____________', { spacing: { before: 360, after: 240 } }),
      p('Freelancer: __________________________    Date: ____________'),
    ] }],
  })
  return Packer.toBlob ? Packer.toBlob(doc) : Packer.toBuffer(doc)
}
