// id must match the node name in books-split.glb.
// To switch a cover, set image, e.g. image: "/books/book_01.jpg"
const list: [title: string, creator: string, image?: string, kind?: string][] = [
  ["Study Group", "Shin Hyung-wook and Yoo Seung-yeon", "/books/study-group.webp", "Manhwa"],
  ["Nonviolent Communication", "Marshall B. Rosenberg", "/books/nonviolent-communication.webp"],
  ["Bloodhounds", "Jeong Chan", "/books/bloodhounds.webp", "Manhwa"],
  ["Duty After School", "Ha Il-kwon", "/books/duty-after-school.webp", "Manhwa"],
  ["Grid Systems in Graphic Design", "Josef Müller-Brockmann", "/books/grid-systems-hardcover.webp"],
  ["Marry My Husband", "Sung Sojak", "/books/marry-my-husband.webp", "Manhwa"],
  ["Black Knight", "Lee Yun-kyun", "/books/black-knight.webp", "Manhwa"],
  ["Dear X", "VANZIUN", "/books/dear-x.webp", "Manhwa"],
  ["Laws of UX", "Jon Yablonski", "/books/laws-of-ux.webp"],
  ["Weak Hero", "Seopass and Kim Jin-seok (Razen)", "/books/weak-hero.webp", "Manhwa"],
  ["Beyond The Story", "Myeongseok Kang and BTS", "/books/beyond-the-story.webp"],
  ["Reborn Rich", "JP and BG", "/books/reborn-rich.webp", "Manhwa"],
];

const about: Record<string, [genre: string, synopsis: string]> = {
  "Study Group": ["Action", "Yoon Ga-min wants to study his way into university, but at his notorious school he's far better at fighting."],
  "Nonviolent Communication": ["Communication", "A method for honest, compassionate conversation built on observations, feelings, needs and requests."],
  "Bloodhounds": ["Action", "Young boxers take on a ruthless loan shark operation."],
  "Duty After School": ["Sci-fi thriller", "Mysterious spheres appear in the sky, and high school seniors are drafted to fight."],
  "Grid Systems in Graphic Design": ["Design", "A visual communication manual on building and using grids in two and three dimensions."],
  "Marry My Husband": ["Romance, revenge", "Betrayed by her husband and best friend, a woman wakes up ten years in the past and sets out to change her fate."],
  "Black Knight": ["Dystopian action", "In a future choked by air pollution, delivery drivers are a lifeline."],
  "Dear X": ["Psychological thriller", "Baek Ah-jin, an adored actress, hides a ruthless side behind her image."],
  "Laws of UX": ["Design", "How principles from psychology can help designers build more intuitive products."],
  "Weak Hero": ["Action", "Gray Yeon, a slight, studious boy, uses wits and strategy to stand up to school bullies."],
  "Beyond The Story": ["Music, biography", "A record of BTS's first ten years, told with the members."],
  "Reborn Rich": ["Drama, revenge", "A loyal employee is betrayed by a conglomerate family, then reborn as its youngest son."],
};

export const bookItems = list.map(([title, creator, image = "", kind = "Book"], i) => ({
  genre: about[title]?.[0],
  synopsis: about[title]?.[1],
  id: `book_${String(i + 2).padStart(2, "0")}`, // book_01 is no longer used
  title,
  creator,
  image,
  kind,
}));