// Sample data — later replaced by Flask API calls (e.g. GET /api/ideas)
const CURRENT_USER = "Sameera Shaik";
const CATEGORIES = ["Technology", "Campus Life", "Sustainability", "Education", "Health"];

let ideas = [
  { id: 1, title: "Smart Canteen Pre-Order App", description: "Order food from the college canteen ahead of time to skip long lunch queues.", author: "Rahul Verma", category: "Technology", tags: ["app", "campus", "food"], status: "Accepted", likes: 48, liked: false, date: "2026-08-12", attachment: "canteen_mockup.pdf", comments: [{ by: "Priya", text: "Would save so much time!" }, { by: "Arjun", text: "Add UPI payments." }, { by: "Neha", text: "Love it." }] },
  { id: 2, title: "Solar Charging Benches", description: "Install solar-powered benches across campus for charging phones and laptops.", author: "Ananya Iyer", category: "Sustainability", tags: ["solar", "green"], status: "Pending", likes: 35, liked: false, date: "2026-09-02", attachment: null, comments: [{ by: "Kiran", text: "Great for the library lawn." }] },
  { id: 3, title: "Peer Tutoring Marketplace", description: "Seniors tutor juniors in tough subjects and earn activity credits.", author: CURRENT_USER, category: "Education", tags: ["learning", "peer"], status: "Pending", likes: 29, liked: false, date: "2026-09-20", attachment: "tutoring_plan.docx", comments: [{ by: "Rahul", text: "I'd join as a tutor." }, { by: "Meera", text: "Needs a rating system." }, { by: "Dev", text: "Yes please!" }, { by: "Sana", text: "Maths first!" }] },
  { id: 4, title: "AI Attendance via Face Recognition", description: "Automate classroom attendance using a camera and face recognition model.", author: "Vikram Rao", category: "Technology", tags: ["ai", "ml"], status: "Rejected", likes: 22, liked: false, date: "2026-07-28", attachment: null, comments: [{ by: "Priya", text: "Privacy concerns though." }] },
  { id: 5, title: "Mental Health Check-in Kiosk", description: "Anonymous kiosks where students can log mood and get counselling resources.", author: "Fatima Khan", category: "Health", tags: ["wellbeing", "campus"], status: "Accepted", likes: 41, liked: false, date: "2026-08-30", attachment: null, comments: [{ by: "Arjun", text: "Very needed." }, { by: "Neha", text: "Keep it anonymous." }] },
  { id: 6, title: "Lost & Found Portal", description: "A simple portal to post and claim lost items on campus.", author: CURRENT_USER, category: "Campus Life", tags: ["app", "campus"], status: "Accepted", likes: 17, liked: false, date: "2026-06-15", attachment: null, comments: [] },
  { id: 7, title: "E-Waste Collection Drive", description: "Monthly drive to collect and responsibly recycle electronic waste.", author: "Karthik N", category: "Sustainability", tags: ["green", "recycle"], status: "Pending", likes: 12, liked: false, date: "2026-10-05", attachment: null, comments: [{ by: "Sana", text: "Partner with local NGOs." }] },
];

let notifications = [
  { text: "Your idea “Lost & Found Portal” was Accepted 🎉", date: "2026-06-20", read: false },
  { text: "Your idea “Peer Tutoring Marketplace” is under review.", date: "2026-09-21", read: false },
];
