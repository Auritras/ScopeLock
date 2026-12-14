// Example requests, the kind that arrive on WhatsApp, each with the client's replies to the questions, so the whole
// loop can be tried without making anything up. Real-world shapes, invented people. The first reply always leaves
// something vague, so the follow-up round shows too.
export const SAMPLES = [
  {
    label: 'Bakery website',
    text: 'Need a site for my bakery, modern look, with online orders, ASAP. My nephew will send photos.',
    replies: [
      'Hi! Home, menu, about and contact pages. Budget around 20k. Launch before Diwali please. Domain we already have (bakery.in). Two rounds of changes is fine. We will write the text ourselves and send our logo.',
      'Budget is ₹22,000 max. Need it live by 25 October. For the look, something like the Theobroma website. It is done when I approve the final pages on my phone. Orders are pickup only, paid by UPI, on our own site. Please set up the hosting for bakery.in too.',
    ],
    // The second reply the way clients really send it: as a voice note, or as a chat screenshot.
    media: { voice: '/samples/bakery-voice-note.ogg', screenshot: '/samples/bakery-chat-screenshot.png' },
  },
  {
    label: 'Gym app',
    text: 'We need an app for our gym where members can book classes and pay monthly. Both Android and iPhone. Members log in with their phone number. Something simple and clean.',
    replies: [
      'Budget is about 3 lakh. We would like it soon, before the new year. Two rounds of changes. We will send the class schedule and trainer photos.',
      'Hard budget ₹3,00,000. Launch date 15 January. For the look, like the Cult.fit app but in our colours, black and orange. Done when it is live on both app stores and our trainers have tested bookings.',
    ],
  },
  {
    label: 'Café logo',
    text: 'Design a logo for my cafe called Brew Theory. I want it modern and minimal. Need PNG and SVG files. Budget 5000.',
    replies: [
      'Need it by 12 December. Three concepts to start, then two rounds of changes. Something nice and warm.',
      'Warm like the Blue Tokai logo: just the name, no illustrations, coffee brown on cream. Done when I approve one final concept and get all the files.',
    ],
  },
  {
    label: 'Hinglish',
    text: 'Bhai ek website chahiye apne kapdon ki dukaan ke liye, online store jaisa, jaldi chahiye aur sasta hona chahiye.',
    replies: [
      'Budget 15 hazaar tak. Diwali se pehle chahiye. Pages: home, products, contact. Photos main bhej dunga.',
      'Final budget ₹15,000. Deadline 20 October. Design simple rakhna, jaise Bewakoof ki site. Do baar changes chalega. Domain aur hosting abhi nahi hai, aap hi le lena. Online order apni site pe hi, payment UPI se, delivery hum khud karenge. Kaam done tab jab site live ho aur main ek order test kar lun.',
    ],
  },
]
