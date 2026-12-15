type Poster = {
  id: string; title: string; creator?: string; genre: string; year: string; accent: string;
  synopsis: string; crops: [number, number, number][];
  cast?: string[]; studio?: string; rating?: string; runtime?: string;
};
const poster = (p: Poster) => ({
  kind: "VHS", image: `/vhs/art/${p.id}.webp`, artHasTitle: true, fullPoster: true, released: p.year, ...p,
});

const entries = [
  {
    id: "friends", title: "Friends", creator: "David Crane & Marta Kauffman", kind: "VHS", genre: "Sitcom", year: "1994", image: "/vhs/art/friends.webp",
    artHasTitle: true, accent: "#f2c230", tagline: "The one with all six", quote: "Same couch. Same coffee.",
    synopsis: "Six friends in New York muddle through jobs, rent and romance, mostly from one orange couch.",
    cast: ["Aniston", "Cox", "Kudrow", "LeBlanc", "Perry", "Schwimmer"], studio: "Warner Bros. Television", rating: "TV-14", runtime: "10 seasons", released: "1994",
    credits: "Starring Jennifer Aniston, Courteney Cox, Lisa Kudrow, Matt LeBlanc, Matthew Perry and David Schwimmer. Created by David Crane and Marta Kauffman.",
    crops: [[0.42, 0.17, 1.6], [0.33, 0.46, 2.8], [0.67, 0.45, 2.8], [0.5, 0.32, 1]],
  },
  {
    id: "arcane", title: "Arcane", creator: "Christian Linke & Alex Yee", kind: "VHS", genre: "Animation", year: "2021", image: "/vhs/art/arcane.webp",
    artHasTitle: true, accent: "#c9a15a", tagline: "Two sisters, two cities", quote: "Progress has a price.",
    synopsis: "As Piltover and Zaun edge toward war, sisters Vi and Jinx end up on opposite sides of it.",
    cast: ["Steinfeld", "Purnell", "Alejandro", "Leung"], studio: "Netflix", rating: "TV-14", runtime: "2 seasons", released: "2021",
    credits: "Voices of Hailee Steinfeld, Ella Purnell, Kevin Alejandro and Katie Leung. Created by Christian Linke and Alex Yee. Animation by Fortiche. Riot Games.",
    crops: [[0.33, 0.22, 1.7], [0.65, 0.5, 2.2], [0.65, 0.2, 2.6], [0.72, 0.88, 1.6]],
  },
  {
    id: "derry-girls", title: "Derry Girls", creator: "Lisa McGee", kind: "VHS", genre: "Sitcom", year: "2018", image: "/vhs/art/derry-girls.webp",
    artHasTitle: true, accent: "#3fa66b", tagline: "Troubles? Try exams", quote: "Grounded again.",
    synopsis: "Growing up in 1990s Derry, Erin and her friends face the Troubles, nuns and their own bad ideas.",
    cast: ["Jackson", "Harland", "Coughlan", "O’Donnell", "Llewellyn"], studio: "Channel 4", rating: "15", runtime: "3 series", released: "2018",
    credits: "Starring Saoirse-Monica Jackson, Louisa Harland, Nicola Coughlan, Jamie-Lee O’Donnell and Dylan Llewellyn. Written by Lisa McGee. Hat Trick Productions.",
    crops: [[0.22, 0.24, 2.2], [0.49, 0.53, 2.2], [0.83, 0.25, 2.2], [0.5, 0.86, 1.1]],
  },
  {
    id: "fleabag", title: "Fleabag", creator: "Phoebe Waller-Bridge", kind: "VHS", genre: "Comedy-drama", year: "2016", image: "/vhs/art/fleabag.webp",
    artHasTitle: true, accent: "#ef7b3a", tagline: "Forgive her. Or don’t", quote: "She’s fine. Honestly.",
    synopsis: "A sharp, grieving woman stumbles through London, family and love, confiding in us as she goes.",
    cast: ["Waller-Bridge", "Clifford", "Colman", "Scott"], studio: "BBC Three", rating: "15", runtime: "2 series", released: "2016",
    credits: "Starring Phoebe Waller-Bridge, Sian Clifford, Olivia Colman, Bill Paterson and Andrew Scott. Written by Phoebe Waller-Bridge. Two Brothers Pictures.",
    crops: [[0.52, 0.33, 2.2], [0.17, 0.15, 2.4], [0.51, 0.8, 3], [0.5, 0.2, 1]],
  },
  {
    id: "blue-eye-samurai", title: "Blue Eye Samurai", creator: "Michael Green & Amber Noizumi", kind: "VHS", genre: "Animation", year: "2023", image: "/vhs/art/blue-eye-samurai.webp",
    artHasTitle: true, accent: "#e0201b", tagline: "Revenge has blue eyes", quote: "Four names. One blade.",
    synopsis: "In Edo-period Japan, a mixed-race swordmaster hides in plain sight while hunting down four men.",
    cast: ["Erskine", "Oka", "Takei", "Song", "Branagh"], studio: "Netflix", rating: "TV-MA", runtime: "Season one", released: "2023",
    credits: "Voices of Maya Erskine, Masi Oka, George Takei, Brenda Song and Kenneth Branagh. Created by Michael Green and Amber Noizumi. Animation by Blue Spirit.",
    crops: [[0.36, 0.48, 1.8], [0.55, 0.45, 3.2], [0.82, 0.62, 2.4], [0.55, 0.1, 1.2]],
  },
  poster({ id: "the-mighty-nein", title: "The Mighty Nein", creator: "Critical Role", genre: "Animation", year: "2025", accent: "#4fd6e0", studio: "Prime Video", rating: "TV-MA",
    synopsis: "A band of misfits with secrets of their own is pulled into a fight over a powerful relic.",
    crops: [[0.54, 0.37, 2.4], [0.72, 0.51, 2.4], [0.28, 0.53, 2.4], [0.34, 0.78, 2.4]] }),
  poster({ id: "alice-in-borderland", title: "Alice in Borderland", creator: "Shinsuke Sato", genre: "Thriller", year: "2020", accent: "#b9d6b0", studio: "Netflix", rating: "TV-MA",
    cast: ["Yamazaki", "Tsuchiya"], synopsis: "Stranded in an empty Tokyo, a gamer must win deadly games to stay alive.",
    crops: [[0.38, 0.52, 2.6], [0.5, 0.5, 2.6], [0.72, 0.56, 2.4], [0.5, 0.2, 1.3]] }),
  poster({ id: "archer", title: "Archer", creator: "Adam Reed", genre: "Animation", year: "2009", accent: "#8fc7f0", studio: "FX", rating: "TV-MA", runtime: "14 seasons",
    cast: ["Benjamin", "Tyler", "Walter"], synopsis: "A vain, reckless secret agent and his dysfunctional colleagues botch mission after mission.",
    crops: [[0.38, 0.36, 1.8], [0.55, 0.65, 2.4], [0.35, 0.83, 2.4], [0.85, 0.62, 2.6]] }),
  poster({ id: "chastity-high", title: "Chastity High", genre: "Drama", year: "2024", accent: "#a98bff", studio: "Netflix", rating: "TV-MA", runtime: "8 episodes",
    cast: ["Mikami", "Miyase"], synopsis: "At an elite school where dating gets you expelled, one student secretly helps couples for cash.",
    crops: [[0.37, 0.37, 2], [0.66, 0.36, 2.2], [0.5, 0.8, 1.4], [0.5, 0.55, 1]] }),
  poster({ id: "girl-from-nowhere", title: "Girl From Nowhere", genre: "Thriller", year: "2018", accent: "#e8302a", studio: "Netflix",
    synopsis: "A mysterious transfer student exposes the lies and cruelty hiding inside each school she joins.",
    crops: [[0.5, 0.42, 2.6], [0.65, 0.58, 2.6], [0.35, 0.62, 2.6], [0.5, 0.18, 1.3]] }),
  poster({ id: "handmaiden", title: "The Handmaiden", creator: "Park Chan-wook", genre: "Thriller", year: "2016", accent: "#d9a94e", runtime: "145 min",
    cast: ["Kim Min-hee", "Kim Tae-ri", "Ha Jung-woo"], synopsis: "A pickpocket poses as a maid to help swindle an heiress, and the plan unravels.",
    crops: [[0.65, 0.28, 2.4], [0.64, 0.89, 2.8], [0.19, 0.22, 2.8], [0.5, 0.52, 1.2]] }),
  poster({ id: "hospital-playlist", title: "Hospital Playlist", creator: "Shin Won-ho", genre: "Medical drama", year: "2020", accent: "#f2d94e", studio: "tvN", runtime: "2 seasons",
    cast: ["Jo Jung-suk", "Yoo Yeon-seok", "Jung Kyung-ho", "Kim Dae-myung", "Jeon Mi-do"], synopsis: "Five doctors, friends since medical school, share work, life and a band.",
    crops: [[0.78, 0.46, 2.2], [0.43, 0.58, 2.4], [0.22, 0.52, 2.4], [0.65, 0.5, 2.4]] }),
  poster({ id: "old-boy", title: "Oldboy", creator: "Park Chan-wook", genre: "Thriller", year: "2003", accent: "#ff4a4a", rating: "R", runtime: "120 min",
    cast: ["Choi Min-sik", "Yoo Ji-tae", "Kang Hye-jung"], synopsis: "Freed after 15 years of unexplained captivity, a man hunts for whoever locked him up.",
    crops: [[0.52, 0.7, 2.4], [0.5, 0.24, 1.6], [0.15, 0.4, 2], [0.85, 0.35, 2]] }),
  poster({ id: "tune-in-to-love", title: "Tune in for Love", creator: "Jung Ji-woo", genre: "Romance", year: "2019", accent: "#a8d672", runtime: "122 min",
    cast: ["Kim Go-eun", "Jung Hae-in"], synopsis: "Two people keep meeting and drifting apart over the years, with a radio show between them.",
    crops: [[0.6, 0.36, 2.4], [0.43, 0.45, 2.6], [0.55, 0.6, 1.3], [0.5, 0.75, 1.6]] }),
  poster({ id: "wlgyt", title: "When Life Gives You Tangerines", creator: "Lim Sang-choon", genre: "Romance", year: "2025", accent: "#f5a23c", studio: "Netflix", runtime: "16 episodes",
    cast: ["IU", "Park Bo-gum"], synopsis: "On Jeju Island, a spirited girl and a steadfast boy build a life across the decades.",
    crops: [[0.66, 0.2, 2.6], [0.31, 0.29, 2.6], [0.5, 0.48, 1.3], [0.5, 0.82, 1.5]] }),
  poster({ id: "hazbin-hotel", title: "Hazbin Hotel", creator: "Vivienne Medrano", genre: "Animated musical", year: "2024", accent: "#ff4f6d", studio: "Prime Video", rating: "TV-MA",
    synopsis: "The princess of Hell opens a hotel to redeem sinners so they can move on to Heaven.",
    crops: [[0.53, 0.37, 2.2], [0.78, 0.65, 2.6], [0.32, 0.58, 2.6], [0.24, 0.73, 2.4]] }),
  poster({ id: "legend-of-vox-machina", title: "The Legend of Vox Machina", creator: "Critical Role", genre: "Animation", year: "2022", accent: "#ff9d3c", studio: "Prime Video", rating: "TV-MA",
    synopsis: "A rowdy band of mercenaries stumbles into saving the realm.",
    crops: [[0.58, 0.45, 2.4], [0.36, 0.45, 2.6], [0.47, 0.62, 2.6], [0.5, 0.3, 1.6]] }),
];

const FILMS = ["handmaiden", "old-boy", "tune-in-to-love"];

// animated titles, with a genre to replace "Animation" so the line doesn't say it twice
const ANIMATED: Record<string, string> = {
  arcane: "Fantasy",
  "blue-eye-samurai": "Action",
  "the-mighty-nein": "Fantasy",
  archer: "Comedy",
  "hazbin-hotel": "Musical comedy",
  "legend-of-vox-machina": "Fantasy",
};

export const vhsItems = entries.map((e) => ({
  ...e,
  kind: FILMS.includes(e.id) ? "Film" : ANIMATED[e.id] ? "Animated series" : "Series",
  genre: ANIMATED[e.id] ?? e.genre,
}));