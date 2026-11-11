window.IDEAHUB_CATEGORIES = ["Technology", "Campus Life", "Sustainability", "Education", "Health"];

const demoStudents = [
  { id: 2, name: "Jordan Lee", email: "student@gmail.com", password: "student123", role: "student", department: "Computer Science", year: "Year 2" },
  { id: 3, name: "Ava Patel", email: "ava.patel@example.test", password: "", role: "student", department: "Environmental Studies", year: "Year 3" },
  { id: 4, name: "Mateo Garcia", email: "mateo.garcia@example.test", password: "", role: "student", department: "Design", year: "Year 1" },
  { id: 5, name: "Priya Nair", email: "priya.nair@example.test", password: "", role: "student", department: "Education", year: "Year 4" },
  { id: 6, name: "Lucas Chen", email: "lucas.chen@example.test", password: "", role: "student", department: "Public Health", year: "Year 2" },
];

const ideaSeeds = [
  ["Campus Garden Network", "Turn unused corners of campus into shared gardens where students can grow herbs and vegetables together.", "Sustainability", ["green", "community"], "Accepted", 18, 1],
  ["Late-Night Study Shuttle", "A small evening shuttle loop would make it easier and safer to travel between the library and residence halls.", "Campus Life", ["transport", "safety"], "Pending", 14, 1],
  ["Peer Tutoring Match", "Match students who want help with classmates who have already completed the same course.", "Education", ["learning", "community"], "Pending", 11, 3],
  ["Refill Station Map", "An accessible map of water refill stations could help everyone avoid buying single-use plastic bottles.", "Sustainability", ["green", "map"], "Accepted", 9, 1],
  ["Quiet Room Finder", "Show which library and campus rooms are quiet, available, and open right now.", "Technology", ["app", "wellbeing"], "Rejected", 8, 2],
  ["Student Skill Swap", "A campus board for exchanging short lessons, from language practice to basic bike repair.", "Campus Life", ["community", "skills"], "Pending", 7, 1],
  ["Accessible Route Notes", "Let students share step-free route information for classrooms, events, and temporary construction areas.", "Technology", ["accessibility", "map"], "Accepted", 6, 2],
  ["Mindful Minute Breaks", "Offer short guided breathing and stretching breaks during long study sessions.", "Health", ["wellbeing", "study"], "Pending", 5, 1],
  ["Course Materials Exchange", "A moderated space to pass on course books and supplies at the end of each term.", "Education", ["sharing", "affordable"], "Pending", 4, 1],
  ["Repair Cafe Pop-Up", "Host monthly volunteer repair sessions for small electronics, clothes, and bikes.", "Sustainability", ["repair", "community"], "Accepted", 4, 2],
  ["Campus Event Buddy", "Help students find someone to attend talks, club fairs, and campus events with.", "Campus Life", ["events", "community"], "Rejected", 3, 1],
  ["Healthy Snack Shelf", "Add clearly labeled affordable snacks to a few high-traffic campus locations.", "Health", ["wellbeing", "food"], "Pending", 3, 5],
];

const ideas = ideaSeeds.map(([title, description, category, tags, status, likes, authorIndex], index) => {
  const author = demoStudents[authorIndex - 1];
  return {
    id: index + 1,
    title,
    description,
    category,
    tags,
    status,
    authorId: author.id,
    author: author.name,
    likedBy: Array.from({ length: likes }, (_, offset) => 100 + offset),
    comments: Array.from({ length: index % 3 }, (_, commentIndex) => ({
      id: index * 3 + commentIndex + 1,
      text: ["I would love to help make this happen.", "This would make campus life easier.", "Great idea - count me in."][commentIndex],
      authorId: demoStudents[(index + commentIndex) % demoStudents.length].id,
      author: demoStudents[(index + commentIndex) % demoStudents.length].name,
      createdAt: new Date(Date.now() - (index + commentIndex + 1) * 86400000).toISOString(),
    })),
    createdAt: new Date(Date.now() - (index + 2) * 86400000).toISOString(),
    attachment: null,
  };
});

const moreIdeas = [
  ["Borrow-a-Bike Toolkit", "A shared toolkit at the bike racks would make small repairs quicker and more affordable.", "Campus Life", ["transport", "sharing"], "Pending"],
  ["Lecture Note Exchange", "Let classmates share organized notes and revision tips for large introductory courses.", "Education", ["learning", "sharing"], "Accepted"],
  ["Campus Compost Crew", "Coordinate food-scrap collection from student kitchens and campus cafes.", "Sustainability", ["green", "food"], "Pending"],
  ["Digital Lost and Found", "A searchable page for lost belongings with a simple way to contact the person who found them.", "Technology", ["app", "campus"], "Rejected"],
  ["Wellbeing Walk Club", "Weekly low-pressure group walks around campus for a study break and a chance to meet people.", "Health", ["wellbeing", "community"], "Pending"],
  ["First-Year Question Board", "A friendly place to ask the practical questions that are easy to miss during orientation.", "Campus Life", ["students", "help"], "Accepted"],
  ["Reusable Event Cup Library", "A returnable cup system for club and student association events.", "Sustainability", ["green", "events"], "Pending"],
  ["Project Partner Finder", "Connect students with complementary skills who want to work on a class or community project.", "Education", ["skills", "community"], "Pending"],
  ["Campus Garden Workshops", "Short seasonal workshops on growing food, saving seeds, and caring for shared garden beds.", "Sustainability", ["green", "learning"], "Accepted"],
  ["Accessible Event Checklist", "A practical checklist that helps clubs plan more welcoming and accessible events.", "Campus Life", ["accessibility", "events"], "Pending"],
  ["Study Group Timer", "A simple shared timer for focused study sessions with built-in stretch reminders.", "Technology", ["study", "wellbeing"], "Rejected"],
  ["Community Fridge Directory", "Keep a current list of campus food-sharing shelves and community fridge opening times.", "Health", ["food", "community"], "Pending"],
  ["Student Zine Shelf", "Give student writers and artists a small rotating display space around campus.", "Campus Life", ["creative", "sharing"], "Pending"],
];

moreIdeas.forEach(([title, description, category, tags, status], index) => {
  const author = demoStudents[index % demoStudents.length];
  ideas.push({
    id: ideas.length + 1,
    title,
    description,
    category,
    tags,
    status,
    authorId: author.id,
    author: author.name,
    likedBy: Array.from({ length: (index % 7) + 1 }, (_, offset) => 200 + offset),
    comments: [],
    createdAt: new Date(Date.now() - (index + 14) * 86400000).toISOString(),
    attachment: null,
  });
});

window.IDEAHUB_DEMO_DATA = {
  users: [
    { id: 1, name: "IDEAHUB Admin", email: "admin@gmail.com", password: "admin123", role: "admin", department: "Student Affairs", year: "Administrator" },
    ...demoStudents,
  ],
  ideas,
  notifications: [
    { id: 1, userId: 2, message: "Welcome! Share an idea that could make campus life better.", createdAt: new Date().toISOString(), isRead: false },
    { id: 2, userId: 2, message: "Your idea \"Campus Garden Network\" was accepted.", createdAt: new Date(Date.now() - 86400000).toISOString(), isRead: true },
  ],
  adminNotifications: [
    { id: 1, message: "The demo dashboard is ready. Review pending student ideas below.", createdAt: new Date().toISOString() },
    { id: 2, message: "A student has submitted an idea for review.", createdAt: new Date(Date.now() - 86400000).toISOString() },
  ],
};
