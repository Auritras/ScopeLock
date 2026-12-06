// The last few reviews, kept in this browser's local storage only (never on the server), so a reviewer can come back
// to them. The landing page lists them, with a way to remove each one or all of them.
const KEY = 'sl_recent'
const MAX = 6

export function loadRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function save(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage full or blocked: the list is a convenience, so carry on without it.
  }
  return list
}

export function addRecent(text, review) {
  const entry = { id: Date.now().toString(36), at: Date.now(), text, review }
  return save([entry, ...loadRecent().filter((r) => r.text !== text)].slice(0, MAX))
}

export const removeRecent = (id) => save(loadRecent().filter((r) => r.id !== id))
export const clearRecent = () => save([])
