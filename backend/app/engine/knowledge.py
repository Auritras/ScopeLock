"""What ScopeLock knows, as plain data: project types, the decisions each one needs, and vague words.

"Missing" is not a guess: a decision is Missing when the request settles none of it. Each decision
says why it matters and what to ask. Edit this file to teach ScopeLock a new project type.
"""

# ---------- decisions ----------
# key: (label, why it matters, question to ask, words that show the request talks about it, weight)
# weight orders the questions: 3 = ask first.
DECISIONS = {
    "deliverable": ("What is being made", "Everything else depends on it.",
                    "What exactly do you need made?", [], 3),
    "deadline": ("Deadline", "Without a date, “done” has no finish line, and the price can't account for rush work.",
                 "By what date do you need it finished?",
                 ["deadline", "by ", "before ", "due", "launch", "date", "this week", "next week", "in a week", "within", "next month",
                  "this month", "end of the month", "days", "tomorrow", "monday", "tuesday",
                  "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april", "may ",
                  "june", "july", "august", "september", "october", "november", "december", "diwali", "eid", "christmas"], 3),
    "budget": ("Budget", "Scope and price have to match; without a budget, any quote is a guess.",
               "What budget do you have in mind for this?",
               ["budget", "₹", "rs", "inr", "rupees", "$", "usd", "price", "cost", "fee", "charge", "lakh", "per video", "per post"], 3),
    "done": ("What counts as done", "Without it, the client decides the project is finished whenever they like.",
             "How will we both know the work is finished and accepted?",
             ["approve", "approval", "sign off", "sign-off", "accept", "acceptance", "handover", "hand over", "done when"], 2),
    "revisions": ("Rounds of changes", "Unlimited changes are the most common source of unpaid work.",
                  "I usually include two rounds of changes. Does that work for you?",
                  ["revision", "changes", "rounds", "iteration", "edits"], 1),
    "content": ("Who provides the content", "Missing text and photos are the most common reason projects stall.",
                "Who will provide the text, photos and logo, and when?",
                ["content", "text", "copy", "photos", "photo", "images", "pictures", "logo", "i will send", "we will send",
                 "will provide", "will share", "material"], 2),
    "pages": ("Pages", "The number of pages drives most of the time and cost.",
              "Which pages do you need (for example home, about, services, contact)?",
              ["page", "pages", "home", "about", "contact", "landing", "menu", "gallery", "services", "single page", "one page"], 3),
    "features": ("What it must do", "Forms, payments or logins each add real work.",
                 "What should people be able to do on it (contact form, booking, payments, login)?",
                 ["form", "booking", "book ", "order", "shop", "store", "cart", "payment", "pay online", "login", "sign up",
                  "signup", "blog", "chat", "whatsapp", "search", "admin", "dashboard", "upload", "map", "newsletter"], 3),
    "style": ("Look and feel", "A look described in words means something different to everyone; examples avoid redesigns.",
              "Could you share two or three sites or designs you like?",
              ["like ", "similar to", "reference", "inspired", "colour", "color", "theme", "style", "http", "www."], 1),
    "hosting": ("Domain and hosting", "Someone has to buy and own the domain and hosting.",
                "Do you already have a domain name and hosting, or should we arrange them?",
                ["domain", "hosting", "host", ".com", ".in", "server", "wordpress", "shopify", "wix"], 1),
    "platforms": ("Platforms", "Android, iOS or both changes the work by up to double.",
                  "Do you need it on Android, iPhone, or both?",
                  ["android", "ios", "iphone", "both", "play store", "app store", "web app"], 3),
    "accounts": ("Accounts and data", "Logins and stored data need a backend, security and privacy work.",
                 "Will users need accounts, and what data will the app store?",
                 ["login", "log in", "account", "sign up", "signup", "profile", "database", "data", "users", "members"], 2),
    "formats": ("Files to hand over", "Print, web and social each need different files.",
                "Which files do you need at the end (for example PNG, SVG, print-ready PDF)?",
                ["png", "svg", "pdf", "vector", "ai file", "jpeg", "jpg", "files", "formats", "print"], 2),
    "brand": ("Brand name and use", "The design depends on the exact name and where it will appear.",
              "What is the exact brand name, and where will it be used?",
              ["name", "called", "brand", "branding", "company", "business", "shop", "store"], 2),
    "concepts": ("Number of concepts", "Each extra concept is a separate piece of work.",
                 "How many first concepts would you like to choose from?",
                 ["concept", "options", "variations", "drafts"], 1),
    "length": ("Length", "Length drives editing time more than anything else.",
               "How long should the final piece be?",
               ["minute", "minutes", "min ", "seconds", "sec", "length", "long", "words", "word count"], 3),
    "footage": ("Raw material", "Editing needs the footage, music and assets in hand.",
                "Who provides the footage, music and any brand assets?",
                ["footage", "clips", "raw", "shoot", "record", "recording", "music", "song", "audio", "voiceover", "voice over"], 2),
    "platform": ("Where it will be posted", "Each platform needs a different shape and length.",
                 "Where will it be posted (Instagram Reels, YouTube, LinkedIn)?",
                 ["instagram", "reel", "reels", "youtube", "shorts", "linkedin", "facebook", "tiktok", "website", "x.com", "twitter"], 2),
    "topics": ("Topics", "Without topics, the writer guesses what to write about.",
               "Which topics or keywords should it cover?",
               ["topic", "about ", "keyword", "subject", "theme", "articles on", "posts on", "blogs on", "writing on"], 2),
    "volume": ("How many pieces", "The number of pieces sets the price and the schedule.",
               "How many pieces do you need, and how often?",
               ["posts", "articles", "blogs", "per week", "per month", "a month", "a week", "pieces", "daily", "weekly"], 3),
    "tone": ("Tone of voice", "The same message in the wrong tone gets rewritten.",
             "What tone should it have (formal, friendly, playful)?",
             ["tone", "formal", "casual", "friendly", "professional", "funny", "playful", "voice"], 1),
}

# ---------- project types ----------
# key: (label, words that suggest it, decisions it needs, in order)
COMMON = ["deadline", "budget", "content", "done", "revisions"]
PROJECT_TYPES = {
    "website": ("Website", ["website", "web site", "site", "landing page", "webpage", "web page", "portfolio site", "online store",
                            "e-commerce", "ecommerce", "wordpress", "shopify", "वेबसाइट", "साइट"],
                ["pages", "features", "style", "hosting"] + COMMON),
    "app": ("App", ["app", "application", "android", "ios", "iphone", "mobile", "ऐप", "एप"],
            ["platforms", "features", "accounts", "style"] + COMMON),
    "logo": ("Logo or branding", ["logo", "branding", "brand identity", "visiting card", "business card", "brand kit", "लोगो"],
             ["brand", "style", "concepts", "formats"] + ["deadline", "budget", "done", "revisions"]),
    "video": ("Video", ["video", "reel", "reels", "edit", "editing", "youtube", "shorts", "vlog", "animation", "motion graphics", "वीडियो", "रील"],
              ["length", "footage", "platform", "style"] + ["deadline", "budget", "done", "revisions"]),
    "content": ("Writing or social media", ["content", "blog", "article", "posts", "copywriting", "caption", "captions",
                                            "social media", "newsletter", "write", "पोस्ट", "ब्लॉग"],
                ["volume", "topics", "tone", "platform"] + ["deadline", "budget", "done", "revisions"]),
}
GENERIC = ("Project", ["deliverable", "features", "style"] + COMMON)

# ---------- vague words ----------
# word: (decision it is about, a measurable question to ask instead)
VAGUE = {
    "modern": ("style", "Could you share two or three sites or designs you consider modern?"),
    "simple": ("features", "What exactly should it include, and what should it leave out?"),
    "clean": ("style", "Could you share an example of the clean look you mean?"),
    "minimal": ("style", "Could you share an example of the minimal look you mean?"),
    "premium": ("style", "Which brands or sites feel premium to you?"),
    "professional": ("style", "Could you share a site that looks professional to you?"),
    "attractive": ("style", "Could you share two or three designs you find attractive?"),
    "catchy": ("style", "Could you share examples of what you'd call catchy?"),
    "unique": ("style", "What should make it stand out from your competitors?"),
    "nice": ("style", "Could you share an example of what you'd like it to look like?"),
    "beautiful": ("style", "Could you share two or three designs you find beautiful?"),
    "user-friendly": ("features", "Who will use it, and what should they be able to do in a few taps?"),
    "user friendly": ("features", "Who will use it, and what should they be able to do in a few taps?"),
    "responsive": ("features", "Which devices must it work well on?"),
    "quickly": ("deadline", "By what date do you need it?"),
    "quick": ("deadline", "By what date do you need it?"),
    "asap": ("deadline", "By what date do you need it?"),
    "urgent": ("deadline", "By what date do you need it, and is that date fixed?"),
    "soon": ("deadline", "By what date do you need it?"),
    "fast": ("deadline", "By what date do you need it?"),
    "jaldi": ("deadline", "By what date do you need it?"),
    "जल्दी": ("deadline", "By what date do you need it?"),
    "cheap": ("budget", "What budget do you have in mind?"),
    "affordable": ("budget", "What budget do you have in mind?"),
    "low budget": ("budget", "What budget do you have in mind?"),
    "sasta": ("budget", "What budget do you have in mind?"),
    "सस्ता": ("budget", "What budget do you have in mind?"),
    "reasonable": ("budget", "What budget do you have in mind?"),
    "some pages": ("pages", "Which pages do you need, exactly?"),
    "a few pages": ("pages", "Which pages do you need, exactly?"),
    "few pages": ("pages", "Which pages do you need, exactly?"),
    "basic": ("features", "What should the basic version include?"),
    "etc": ("features", "Could you list everything you need, so nothing is assumed?"),
    "and so on": ("features", "Could you list everything you need, so nothing is assumed?"),
    "something like": ("style", "Could you share the example you have in mind?"),
    "best": ("done", "How will you judge that it is good enough to accept?"),
    "perfect": ("done", "How will you judge that it is good enough to accept?"),
    "high quality": ("done", "How will you judge the quality when you accept it?"),
    "badhiya": ("style", "Could you share an example of what you'd like it to look like?"),
    "accha": ("style", "Could you share an example of what you'd like it to look like?"),
    "अच्छा": ("style", "Could you share an example of what you'd like it to look like?"),
    "बढ़िया": ("style", "Could you share an example of what you'd like it to look like?"),
}

# ---------- features named but not described ----------
# "with online orders" settles that there are orders, not how they work. Each named feature hides real work, so a
# named one is Unclear until every part of how it works is said, in the request or in a reply; the question asks
# only the parts still missing ("Pickup only, pay at counter" leaves just the platform to ask about).
# name: (words that name it, from a word start; [(words that answer a part, the part to ask)])
FEATURE_DETAILS = {
    "orders": (["orders", "ordering", "online order", "shop", "store", "cart", "e-commerce", "ecommerce", "sell online"], [
        (["pay", "paid", "upi", "cash", "card", "razorpay", "gpay", "paytm", "phonepe"],
         "should customers pay online or on delivery"),
        (["pickup", "pick up", "pick-up", "takeaway", "take away", "delivery", "deliver"],
         "is it delivery, pickup or both"),
        (["swiggy", "zomato", "shopify", "dunzo", "platform", "own site", "own website", "our site", "our website",
          "apni site", "site pe hi", "only on the site", "no app"],
         "do you already sell on a platform"),
    ]),
    "payments": (["payment", "pay online", "checkout"], [
        (["upi", "card", "net banking", "netbanking", "wallet"], "which ways to pay (UPI, cards)"),
        (["razorpay", "paytm", "stripe", "paypal", "phonepe", "cashfree", "gateway", "payment account"],
         "do you already have a payment account such as Razorpay"),
    ]),
    "booking": (["booking", "book a", "appointment", "reservation"], [
        (["slot", "calendar", "timing", "time slot", "schedule"], "what can be booked, in what time slots"),
        (["advance", "deposit", "prepaid", "pay"], "should a booking be paid for in advance"),
    ]),
    "logins": (["login", "log in", "sign up", "signup", "accounts", "user account", "members"], [
        (["admin", "role", "otp", "google login", "password", "profile", "phone number"],
         "who logs in, and what can they do once they have"),
    ]),
}
