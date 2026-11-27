// DEMO FIXTURES — not live TMDB data.
// Used only when no TMDB credentials are configured. Titles are real works so the app can be
// exercised realistically, but every value here is hand-entered sample data: synopses are short
// summaries written for this demo, episode titles and air dates are generated, and no artwork is
// included (the app's generated poster art is shown instead). Provider id is 'demo', so these
// records can never collide with real TMDB identities.

export interface FixturePerson {
  id: string;
  name: string;
  original?: string;
  bio?: string;
  birthday?: string;
  place?: string;
  dept?: string;
}

export interface FixtureCredit {
  p: string; // person id
  character?: string;
  job?: string;
}

export interface FixtureSeason {
  n: number;
  start: string; // first air date
  eps: number;
  cadenceDays?: number;
  runtime?: number;
  name?: string;
  futureFromToday?: boolean; // episodes generated relative to today so some are unaired
}

export interface FixtureTitle {
  id: string;
  type: 'movie' | 'tv';
  title: string;
  original?: string;
  lang: string | null;
  origin: string[];
  production?: string[];
  spoken?: string[];
  date: string | null;
  lastAir?: string;
  runtime?: number;
  epRuntime?: number;
  genres: number[];
  status: string;
  format?: string;
  overview: string;
  tagline?: string;
  score?: number;
  votes?: number;
  keywords?: number[];
  alt?: string[];
  cast: FixtureCredit[];
  crew: FixtureCredit[];
  seasons?: FixtureSeason[];
  related?: string[];
  imdb?: string;
}

export const GENRE_NAMES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
  10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Science Fiction', 53: 'Thriller', 10752: 'War', 10759: 'Action & Adventure', 10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics',
};

export const PEOPLE: FixturePerson[] = [
  { id: 'hyun-bin', name: 'Hyun Bin', original: '현빈', dept: 'Acting', birthday: '1982-09-25', place: 'Seoul, South Korea' },
  { id: 'son-ye-jin', name: 'Son Ye-jin', original: '손예진', dept: 'Acting', place: 'Daegu, South Korea' },
  { id: 'seo-ji-hye', name: 'Seo Ji-hye', dept: 'Acting' },
  { id: 'kim-jung-hyun', name: 'Kim Jung-hyun', dept: 'Acting' },
  { id: 'lee-jeong-hyo', name: 'Lee Jeong-hyo', dept: 'Directing' },
  { id: 'park-ji-eun', name: 'Park Ji-eun', dept: 'Writing' },
  { id: 'lee-sun-kyun', name: 'Lee Sun-kyun', original: '이선균', dept: 'Acting', bio: 'Korean actor known for character-driven film and television work.' },
  { id: 'iu', name: 'IU', original: '아이유', dept: 'Acting', bio: 'Singer-songwriter and actor.' },
  { id: 'kim-won-seok', name: 'Kim Won-seok', dept: 'Directing' },
  { id: 'lee-jung-jae', name: 'Lee Jung-jae', dept: 'Acting' },
  { id: 'park-hae-soo', name: 'Park Hae-soo', dept: 'Acting' },
  { id: 'jung-ho-yeon', name: 'Jung Ho-yeon', dept: 'Acting' },
  { id: 'wi-ha-joon', name: 'Wi Ha-joon', dept: 'Acting' },
  { id: 'hwang-dong-hyuk', name: 'Hwang Dong-hyuk', dept: 'Directing' },
  { id: 'song-kang-ho', name: 'Song Kang-ho', original: '송강호', dept: 'Acting' },
  { id: 'cho-yeo-jeong', name: 'Cho Yeo-jeong', dept: 'Acting' },
  { id: 'choi-woo-shik', name: 'Choi Woo-shik', dept: 'Acting' },
  { id: 'park-so-dam', name: 'Park So-dam', dept: 'Acting' },
  { id: 'bong-joon-ho', name: 'Bong Joon Ho', original: '봉준호', dept: 'Directing' },
  { id: 'choi-min-sik', name: 'Choi Min-sik', dept: 'Acting' },
  { id: 'yoo-ji-tae', name: 'Yoo Ji-tae', dept: 'Acting' },
  { id: 'kang-hye-jung', name: 'Kang Hye-jung', dept: 'Acting' },
  { id: 'park-chan-wook', name: 'Park Chan-wook', dept: 'Directing' },
  { id: 'josh-brolin', name: 'Josh Brolin', dept: 'Acting' },
  { id: 'elizabeth-olsen', name: 'Elizabeth Olsen', dept: 'Acting' },
  { id: 'sharlto-copley', name: 'Sharlto Copley', dept: 'Acting' },
  { id: 'spike-lee', name: 'Spike Lee', dept: 'Directing' },
  { id: 'bryan-cranston', name: 'Bryan Cranston', dept: 'Acting' },
  { id: 'aaron-paul', name: 'Aaron Paul', dept: 'Acting' },
  { id: 'anna-gunn', name: 'Anna Gunn', dept: 'Acting' },
  { id: 'vince-gilligan', name: 'Vince Gilligan', dept: 'Writing' },
  { id: 'jeremy-allen-white', name: 'Jeremy Allen White', dept: 'Acting' },
  { id: 'ebon-moss-bachrach', name: 'Ebon Moss-Bachrach', dept: 'Acting' },
  { id: 'ayo-edebiri', name: 'Ayo Edebiri', dept: 'Acting' },
  { id: 'christopher-storer', name: 'Christopher Storer', dept: 'Writing' },
  { id: 'cillian-murphy', name: 'Cillian Murphy', dept: 'Acting' },
  { id: 'emily-blunt', name: 'Emily Blunt', dept: 'Acting' },
  { id: 'robert-downey-jr', name: 'Robert Downey Jr.', dept: 'Acting' },
  { id: 'christopher-nolan', name: 'Christopher Nolan', dept: 'Directing' },
  { id: 'youn-yuh-jung', name: 'Youn Yuh-jung', dept: 'Acting' },
  { id: 'lee-min-ho', name: 'Lee Min-ho', dept: 'Acting' },
  { id: 'kim-min-ha', name: 'Kim Min-ha', dept: 'Acting' },
  { id: 'soo-hugh', name: 'Soo Hugh', dept: 'Writing' },
  { id: 'ntr-jr', name: 'N. T. Rama Rao Jr.', dept: 'Acting' },
  { id: 'ram-charan', name: 'Ram Charan', dept: 'Acting' },
  { id: 'alia-bhatt', name: 'Alia Bhatt', dept: 'Acting' },
  { id: 'ajay-devgn', name: 'Ajay Devgn', dept: 'Acting', bio: 'Hindi film actor, director, and producer.' },
  { id: 'ss-rajamouli', name: 'S. S. Rajamouli', dept: 'Directing' },
  { id: 'aamir-khan', name: 'Aamir Khan', dept: 'Acting' },
  { id: 'r-madhavan', name: 'R. Madhavan', dept: 'Acting' },
  { id: 'sharman-joshi', name: 'Sharman Joshi', dept: 'Acting' },
  { id: 'kareena-kapoor', name: 'Kareena Kapoor Khan', dept: 'Acting' },
  { id: 'rajkumar-hirani', name: 'Rajkumar Hirani', dept: 'Directing' },
  { id: 'mohanlal', name: 'Mohanlal', dept: 'Acting' },
  { id: 'meena', name: 'Meena', dept: 'Acting' },
  { id: 'jeethu-joseph', name: 'Jeethu Joseph', dept: 'Directing' },
  { id: 'tabu', name: 'Tabu', dept: 'Acting' },
  { id: 'shriya-saran', name: 'Shriya Saran', dept: 'Acting' },
  { id: 'nishikant-kamat', name: 'Nishikant Kamat', dept: 'Directing' },
  { id: 'manoj-bajpayee', name: 'Manoj Bajpayee', dept: 'Acting' },
  { id: 'priyamani', name: 'Priyamani', dept: 'Acting' },
  { id: 'sharib-hashmi', name: 'Sharib Hashmi', dept: 'Acting' },
  { id: 'raj-dk', name: 'Raj & DK', dept: 'Writing' },
  { id: 'soubin-shahir', name: 'Soubin Shahir', dept: 'Acting' },
  { id: 'shane-nigam', name: 'Shane Nigam', dept: 'Acting' },
  { id: 'fahadh-faasil', name: 'Fahadh Faasil', dept: 'Acting' },
  { id: 'madhu-c-narayanan', name: 'Madhu C. Narayanan', dept: 'Directing' },
  { id: 'rumi-hiiragi', name: 'Rumi Hiiragi', original: '柊瑠美', dept: 'Acting' },
  { id: 'miyu-irino', name: 'Miyu Irino', original: '入野自由', dept: 'Acting' },
  { id: 'mari-natsuki', name: 'Mari Natsuki', dept: 'Acting' },
  { id: 'hayao-miyazaki', name: 'Hayao Miyazaki', original: '宮崎駿', dept: 'Directing' },
  { id: 'atsumi-tanezaki', name: 'Atsumi Tanezaki', original: '種﨑敦美', dept: 'Acting' },
  { id: 'kana-ichinose', name: 'Kana Ichinose', dept: 'Acting' },
  { id: 'chiaki-kobayashi', name: 'Chiaki Kobayashi', dept: 'Acting' },
  { id: 'keiichiro-saito', name: 'Keiichiro Saito', dept: 'Directing' },
  { id: 'yuki-kaji', name: 'Yuki Kaji', original: '梶裕貴', dept: 'Acting' },
  { id: 'yui-ishikawa', name: 'Yui Ishikawa', dept: 'Acting' },
  { id: 'marina-inoue', name: 'Marina Inoue', dept: 'Acting' },
  { id: 'ryunosuke-kamiki', name: 'Ryunosuke Kamiki', dept: 'Acting' },
  { id: 'mone-kamishiraishi', name: 'Mone Kamishiraishi', dept: 'Acting' },
  { id: 'makoto-shinkai', name: 'Makoto Shinkai', original: '新海誠', dept: 'Directing' },
  { id: 'shameik-moore', name: 'Shameik Moore', dept: 'Acting' },
  { id: 'hailee-steinfeld', name: 'Hailee Steinfeld', dept: 'Acting' },
  { id: 'maya-erskine', name: 'Maya Erskine', dept: 'Acting' },
  { id: 'craig-foster', name: 'Craig Foster', dept: 'Acting' },
  { id: 'pippa-ehrlich', name: 'Pippa Ehrlich', dept: 'Directing' },
  { id: 'louis-hofmann', name: 'Louis Hofmann', dept: 'Acting' },
  { id: 'lisa-vicari', name: 'Lisa Vicari', dept: 'Acting' },
  { id: 'baran-bo-odar', name: 'Baran bo Odar', dept: 'Directing' },
  { id: 'chutimon', name: 'Chutimon Chuengcharoensukying', dept: 'Acting' },
  { id: 'chanon', name: 'Chanon Santinatornkul', dept: 'Acting' },
  { id: 'nattawut', name: 'Nattawut Poonpiriya', dept: 'Directing' },
  { id: 'tony-leung', name: 'Tony Leung Chiu-wai', original: '梁朝偉', dept: 'Acting' },
  { id: 'maggie-cheung', name: 'Maggie Cheung', original: '張曼玉', dept: 'Acting' },
  { id: 'wong-kar-wai', name: 'Wong Kar-wai', original: '王家衛', dept: 'Directing' },
  { id: 'lee-hye-ri', name: 'Lee Hye-ri', dept: 'Acting' },
  { id: 'ryu-jun-yeol', name: 'Ryu Jun-yeol', dept: 'Acting' },
  { id: 'park-bo-gum', name: 'Park Bo-gum', dept: 'Acting' },
  { id: 'shin-won-ho', name: 'Shin Won-ho', dept: 'Directing' },
];

export const TITLES: FixtureTitle[] = [
  {
    id: 'kr-cloy', type: 'tv', title: 'Crash Landing on You', original: '사랑의 불시착', lang: 'ko', origin: ['KR'],
    date: '2019-12-14', lastAir: '2020-02-16', epRuntime: 80, genres: [35, 18], status: 'Ended', format: 'Scripted',
    overview: 'A paragliding accident carries a South Korean heiress across the border, where a North Korean officer decides to hide her.',
    score: 8.6, votes: 1500, alt: ['CLOY', 'Love\'s Emergency Landing'],
    cast: [{ p: 'hyun-bin', character: 'Ri Jeong-hyeok' }, { p: 'son-ye-jin', character: 'Yoon Se-ri' }, { p: 'seo-ji-hye', character: 'Seo Dan' }, { p: 'kim-jung-hyun', character: 'Gu Seung-jun' }],
    crew: [{ p: 'lee-jeong-hyo', job: 'Director' }, { p: 'park-ji-eun', job: 'Writer' }],
    seasons: [{ n: 0, start: '2020-02-01', eps: 3, cadenceDays: 7, name: 'Specials' }, { n: 1, start: '2019-12-14', eps: 16, cadenceDays: 3.5 }],
    related: ['kr-mymister', 'kr-reply1988', 'us-pachinko'],
  },
  {
    id: 'kr-mymister', type: 'tv', title: 'My Mister', original: '나의 아저씨', lang: 'ko', origin: ['KR'],
    date: '2018-03-21', lastAir: '2018-05-17', epRuntime: 77, genres: [18], status: 'Ended', format: 'Scripted',
    overview: 'A worn-down engineer and a young temp worker carrying debts of her own slowly become each other\'s quiet support.',
    score: 8.8, votes: 600, alt: ['My Ajusshi'],
    cast: [{ p: 'lee-sun-kyun', character: 'Park Dong-hoon' }, { p: 'iu', character: 'Lee Ji-an' }],
    crew: [{ p: 'kim-won-seok', job: 'Director' }],
    seasons: [{ n: 1, start: '2018-03-21', eps: 16, cadenceDays: 3.5 }],
    related: ['kr-cloy', 'kr-reply1988'],
  },
  {
    id: 'kr-squidgame', type: 'tv', title: 'Squid Game', original: '오징어 게임', lang: 'ko', origin: ['KR'],
    date: '2021-09-17', lastAir: '2025-06-27', epRuntime: 55, genres: [10759, 9648, 18], status: 'Ended', format: 'Scripted',
    overview: 'Hundreds of people buried in debt accept an invitation to play children\'s games for a fortune, with lethal stakes.',
    score: 7.9, votes: 15000,
    cast: [{ p: 'lee-jung-jae', character: 'Seong Gi-hun' }, { p: 'park-hae-soo', character: 'Cho Sang-woo' }, { p: 'jung-ho-yeon', character: 'Kang Sae-byeok' }, { p: 'wi-ha-joon', character: 'Hwang Jun-ho' }],
    crew: [{ p: 'hwang-dong-hyuk', job: 'Creator' }],
    seasons: [{ n: 1, start: '2021-09-17', eps: 9, cadenceDays: 0 }, { n: 2, start: '2024-12-26', eps: 7, cadenceDays: 0 }, { n: 3, start: '2025-06-27', eps: 6, cadenceDays: 0 }],
    related: ['kr-parasite', 'kr-oldboy'],
  },
  {
    id: 'kr-parasite', type: 'movie', title: 'Parasite', original: '기생충', lang: 'ko', origin: ['KR'],
    date: '2019-05-30', runtime: 133, genres: [35, 53, 18], status: 'Released',
    overview: 'An unemployed family talks its way, one member at a time, into the household of a wealthy family.',
    tagline: 'Act like you own the place.', score: 8.5, votes: 19000, imdb: 'tt6751668',
    cast: [{ p: 'song-kang-ho', character: 'Kim Ki-taek' }, { p: 'lee-sun-kyun', character: 'Park Dong-ik' }, { p: 'cho-yeo-jeong', character: 'Choi Yeon-gyo' }, { p: 'choi-woo-shik', character: 'Kim Ki-woo' }, { p: 'park-so-dam', character: 'Kim Ki-jung' }],
    crew: [{ p: 'bong-joon-ho', job: 'Director' }, { p: 'bong-joon-ho', job: 'Screenplay' }],
    related: ['kr-oldboy', 'kr-squidgame', 'hk-moodforlove'],
  },
  {
    id: 'kr-oldboy', type: 'movie', title: 'Oldboy', original: '올드보이', lang: 'ko', origin: ['KR'],
    date: '2003-11-21', runtime: 120, genres: [18, 53, 9648, 28], status: 'Released',
    overview: 'Released after fifteen years of unexplained imprisonment, a man has five days to learn who locked him away and why.',
    score: 8.3, votes: 9000, imdb: 'tt0364569',
    cast: [{ p: 'choi-min-sik', character: 'Oh Dae-su' }, { p: 'yoo-ji-tae', character: 'Lee Woo-jin' }, { p: 'kang-hye-jung', character: 'Mi-do' }],
    crew: [{ p: 'park-chan-wook', job: 'Director' }],
    related: ['kr-parasite', 'us-oldboy'],
  },
  {
    id: 'us-oldboy', type: 'movie', title: 'Oldboy', lang: 'en', origin: ['US'],
    date: '2013-11-27', runtime: 104, genres: [18, 53, 9648, 28], status: 'Released',
    overview: 'An American remake: an advertising executive held captive for twenty years searches for his captor after his sudden release.',
    score: 5.8, votes: 2400, imdb: 'tt1321511',
    cast: [{ p: 'josh-brolin', character: 'Joe Doucett' }, { p: 'elizabeth-olsen', character: 'Marie Sebastian' }, { p: 'sharlto-copley', character: 'Adrian Pryce' }],
    crew: [{ p: 'spike-lee', job: 'Director' }],
    related: ['kr-oldboy'],
  },
  {
    id: 'us-breakingbad', type: 'tv', title: 'Breaking Bad', lang: 'en', origin: ['US'],
    date: '2008-01-20', lastAir: '2013-09-29', epRuntime: 47, genres: [18, 80], status: 'Ended', format: 'Scripted',
    overview: 'A chemistry teacher facing a terminal diagnosis turns to making methamphetamine to secure his family\'s future.',
    score: 8.9, votes: 14000, imdb: 'tt0903747',
    cast: [{ p: 'bryan-cranston', character: 'Walter White' }, { p: 'aaron-paul', character: 'Jesse Pinkman' }, { p: 'anna-gunn', character: 'Skyler White' }],
    crew: [{ p: 'vince-gilligan', job: 'Creator' }],
    seasons: [
      { n: 1, start: '2008-01-20', eps: 7 }, { n: 2, start: '2009-03-08', eps: 13 }, { n: 3, start: '2010-03-21', eps: 13 },
      { n: 4, start: '2011-07-17', eps: 13 }, { n: 5, start: '2012-07-15', eps: 16 },
    ],
    related: ['us-thebear', 'de-dark'],
  },
  {
    id: 'us-thebear', type: 'tv', title: 'The Bear', lang: 'en', origin: ['US'],
    date: '2022-06-23', epRuntime: 32, genres: [35, 18], status: 'Returning Series', format: 'Scripted',
    overview: 'A fine-dining chef comes home to Chicago to run his late brother\'s chaotic sandwich shop.',
    score: 8.1, votes: 1200,
    cast: [{ p: 'jeremy-allen-white', character: 'Carmen "Carmy" Berzatto' }, { p: 'ebon-moss-bachrach', character: 'Richie Jerimovich' }, { p: 'ayo-edebiri', character: 'Sydney Adamu' }],
    crew: [{ p: 'christopher-storer', job: 'Creator' }],
    seasons: [
      { n: 1, start: '2022-06-23', eps: 8, cadenceDays: 0 }, { n: 2, start: '2023-06-22', eps: 10, cadenceDays: 0 },
      { n: 3, start: '2024-06-26', eps: 10, cadenceDays: 0 }, { n: 4, start: '2025-06-25', eps: 10, cadenceDays: 0 },
      { n: 5, start: '', eps: 6, cadenceDays: 7, futureFromToday: true },
    ],
    related: ['us-breakingbad'],
  },
  {
    id: 'us-oppenheimer', type: 'movie', title: 'Oppenheimer', lang: 'en', origin: ['US'], production: ['US', 'GB'],
    date: '2023-07-19', runtime: 181, genres: [18, 36], status: 'Released',
    overview: 'The physicist who led the Manhattan Project, before and after the first atomic test.',
    score: 8.1, votes: 9000, imdb: 'tt15398776',
    cast: [{ p: 'cillian-murphy', character: 'J. Robert Oppenheimer' }, { p: 'emily-blunt', character: 'Kitty Oppenheimer' }, { p: 'robert-downey-jr', character: 'Lewis Strauss' }],
    crew: [{ p: 'christopher-nolan', job: 'Director' }],
    related: ['us-breakingbad'],
  },
  {
    id: 'us-pachinko', type: 'tv', title: 'Pachinko', original: '파친코', lang: 'ko', origin: ['US', 'KR'], spoken: ['ko', 'ja', 'en'],
    date: '2022-03-25', lastAir: '2024-10-11', epRuntime: 60, genres: [18], status: 'Ended', format: 'Scripted',
    overview: 'Four generations of a Korean immigrant family, from colonial-era Busan to Osaka and New York.',
    score: 8.0, votes: 400,
    cast: [{ p: 'youn-yuh-jung', character: 'Sunja' }, { p: 'kim-min-ha', character: 'Young Sunja' }, { p: 'lee-min-ho', character: 'Koh Hansu' }],
    crew: [{ p: 'soo-hugh', job: 'Creator' }],
    seasons: [{ n: 1, start: '2022-03-25', eps: 8 }, { n: 2, start: '2024-08-23', eps: 8 }],
    related: ['kr-cloy', 'kr-mymister'],
  },
  {
    id: 'in-rrr', type: 'movie', title: 'RRR', original: 'రౌద్రం రణం రుధిరం', lang: 'te', origin: ['IN'],
    date: '2022-03-24', runtime: 187, genres: [28, 18], status: 'Released',
    overview: 'In 1920s colonial India, two revolutionaries on opposite paths form a friendship that changes both of their missions.',
    score: 7.8, votes: 1300, alt: ['Rise Roar Revolt', 'Raudram Ranam Rudhiram'], imdb: 'tt8178634',
    cast: [{ p: 'ntr-jr', character: 'Komaram Bheem' }, { p: 'ram-charan', character: 'Alluri Sitarama Raju' }, { p: 'alia-bhatt', character: 'Sita' }, { p: 'ajay-devgn', character: 'Venkatarama Raju' }],
    crew: [{ p: 'ss-rajamouli', job: 'Director' }],
    related: ['in-3idiots', 'in-drishyam-hi'],
  },
  {
    id: 'in-3idiots', type: 'movie', title: '3 Idiots', lang: 'hi', origin: ['IN'],
    date: '2009-12-25', runtime: 170, genres: [35, 18], status: 'Released',
    overview: 'Two friends retrace the path of the brilliant, rule-bending classmate who vanished after engineering college.',
    score: 8.0, votes: 2300, imdb: 'tt1187043',
    cast: [{ p: 'aamir-khan', character: 'Ranchoddas "Rancho" Chanchad' }, { p: 'r-madhavan', character: 'Farhan Qureshi' }, { p: 'sharman-joshi', character: 'Raju Rastogi' }, { p: 'kareena-kapoor', character: 'Pia Sahastrabuddhe' }],
    crew: [{ p: 'rajkumar-hirani', job: 'Director' }],
    related: ['in-rrr', 'in-familyman'],
  },
  {
    id: 'in-drishyam-ml', type: 'movie', title: 'Drishyam', original: 'ദൃശ്യം', lang: 'ml', origin: ['IN'],
    date: '2013-12-19', runtime: 160, genres: [53, 80, 18], status: 'Released',
    overview: 'A cable-TV operator who learned everything from films uses that knowledge to shield his family from a police investigation.',
    score: 8.0, votes: 300,
    cast: [{ p: 'mohanlal', character: 'Georgekutty' }, { p: 'meena', character: 'Rani' }],
    crew: [{ p: 'jeethu-joseph', job: 'Director' }],
    related: ['in-drishyam-hi', 'in-kumbalangi'],
  },
  {
    id: 'in-drishyam-hi', type: 'movie', title: 'Drishyam', original: 'दृश्यम', lang: 'hi', origin: ['IN'],
    date: '2015-07-31', runtime: 163, genres: [53, 80, 18], status: 'Released',
    overview: 'Hindi remake of the Malayalam thriller: a devoted father outwits a relentless inspector general.',
    score: 7.9, votes: 500,
    cast: [{ p: 'ajay-devgn', character: 'Vijay Salgaonkar' }, { p: 'tabu', character: 'Meera Deshmukh' }, { p: 'shriya-saran', character: 'Nandini Salgaonkar' }],
    crew: [{ p: 'nishikant-kamat', job: 'Director' }],
    related: ['in-drishyam-ml', 'in-rrr'],
  },
  {
    id: 'in-familyman', type: 'tv', title: 'The Family Man', lang: 'hi', origin: ['IN'], spoken: ['hi', 'ta', 'en'],
    date: '2019-09-20', lastAir: '2025-11-21', epRuntime: 45, genres: [10759, 18, 35], status: 'Returning Series', format: 'Scripted',
    overview: 'A middle-class father secretly works for a counter-terrorism cell while his family thinks he pushes paper.',
    score: 8.2, votes: 300,
    cast: [{ p: 'manoj-bajpayee', character: 'Srikant Tiwari' }, { p: 'priyamani', character: 'Suchitra Tiwari' }, { p: 'sharib-hashmi', character: 'J. K. Talpade' }],
    crew: [{ p: 'raj-dk', job: 'Creator' }],
    seasons: [{ n: 1, start: '2019-09-20', eps: 10, cadenceDays: 0 }, { n: 2, start: '2021-06-04', eps: 9, cadenceDays: 0 }, { n: 3, start: '2025-11-21', eps: 7, cadenceDays: 0 }],
    related: ['in-3idiots'],
  },
  {
    id: 'in-kumbalangi', type: 'movie', title: 'Kumbalangi Nights', original: 'കുമ്പളങ്ങി നൈറ്റ്സ്', lang: 'ml', origin: ['IN'],
    date: '2019-02-07', runtime: 135, genres: [18, 35], status: 'Released',
    overview: 'Four estranged brothers share a half-finished house on the backwaters of Kochi and learn to be a family.',
    score: 8.0, votes: 200,
    cast: [{ p: 'soubin-shahir', character: 'Saji' }, { p: 'shane-nigam', character: 'Bobby' }, { p: 'fahadh-faasil', character: 'Shammi' }],
    crew: [{ p: 'madhu-c-narayanan', job: 'Director' }],
    related: ['in-drishyam-ml'],
  },
  {
    id: 'jp-spiritedaway', type: 'movie', title: 'Spirited Away', original: '千と千尋の神隠し', lang: 'ja', origin: ['JP'],
    date: '2001-07-20', runtime: 125, genres: [16, 10751, 14], status: 'Released', keywords: [210024],
    overview: 'A ten-year-old girl takes a job in a bathhouse for spirits to free her parents from a witch\'s spell.',
    score: 8.5, votes: 17000, alt: ['Sen to Chihiro no Kamikakushi'], imdb: 'tt0245429',
    cast: [{ p: 'rumi-hiiragi', character: 'Chihiro Ogino (voice)' }, { p: 'miyu-irino', character: 'Haku (voice)' }, { p: 'mari-natsuki', character: 'Yubaba / Zeniba (voice)' }],
    crew: [{ p: 'hayao-miyazaki', job: 'Director' }, { p: 'hayao-miyazaki', job: 'Screenplay' }],
    related: ['jp-yourname', 'jp-frieren'],
  },
  {
    id: 'jp-frieren', type: 'tv', title: 'Frieren: Beyond Journey\'s End', original: '葬送のフリーレン', lang: 'ja', origin: ['JP'],
    date: '2023-09-29', epRuntime: 24, genres: [16, 10759, 10765, 18], status: 'Returning Series', format: 'Scripted', keywords: [210024],
    overview: 'An elf mage who outlived her adventuring party sets out to understand the people she barely took time to know.',
    score: 8.9, votes: 500, alt: ['Sousou no Frieren'],
    cast: [{ p: 'atsumi-tanezaki', character: 'Frieren (voice)' }, { p: 'kana-ichinose', character: 'Fern (voice)' }, { p: 'chiaki-kobayashi', character: 'Stark (voice)' }],
    crew: [{ p: 'keiichiro-saito', job: 'Director' }],
    seasons: [{ n: 1, start: '2023-09-29', eps: 28 }, { n: 2, start: '2026-01-16', eps: 10 }],
    related: ['jp-aot', 'jp-spiritedaway'],
  },
  {
    id: 'jp-aot', type: 'tv', title: 'Attack on Titan', original: '進撃の巨人', lang: 'ja', origin: ['JP'],
    date: '2013-04-07', lastAir: '2023-11-05', epRuntime: 24, genres: [16, 10765, 10759], status: 'Ended', format: 'Scripted', keywords: [210024],
    overview: 'Humanity lives behind enormous walls to survive giant humanoid Titans, until the walls are breached.',
    score: 8.7, votes: 7000, alt: ['Shingeki no Kyojin'],
    cast: [{ p: 'yuki-kaji', character: 'Eren Yeager (voice)' }, { p: 'yui-ishikawa', character: 'Mikasa Ackerman (voice)' }, { p: 'marina-inoue', character: 'Armin Arlert (voice)' }],
    crew: [],
    seasons: [{ n: 0, start: '2013-12-09', eps: 4, cadenceDays: 60, name: 'Specials' }, { n: 1, start: '2013-04-07', eps: 25 }, { n: 2, start: '2017-04-01', eps: 12 }, { n: 3, start: '2018-07-23', eps: 22 }, { n: 4, start: '2020-12-07', eps: 30 }],
    related: ['jp-frieren'],
  },
  {
    id: 'jp-yourname', type: 'movie', title: 'Your Name.', original: '君の名は。', lang: 'ja', origin: ['JP'],
    date: '2016-08-26', runtime: 106, genres: [16, 10749, 18], status: 'Released', keywords: [210024],
    overview: 'A Tokyo boy and a small-town girl begin waking up in each other\'s bodies, then the switching suddenly stops.',
    score: 8.5, votes: 11000, alt: ['Kimi no Na wa.'],
    cast: [{ p: 'ryunosuke-kamiki', character: 'Taki Tachibana (voice)' }, { p: 'mone-kamishiraishi', character: 'Mitsuha Miyamizu (voice)' }],
    crew: [{ p: 'makoto-shinkai', job: 'Director' }],
    related: ['jp-spiritedaway'],
  },
  {
    id: 'us-spiderverse', type: 'movie', title: 'Spider-Man: Into the Spider-Verse', lang: 'en', origin: ['US'],
    date: '2018-12-06', runtime: 117, genres: [16, 28, 12, 878], status: 'Released',
    overview: 'Brooklyn teenager Miles Morales gains spider powers and meets other Spider-People from parallel dimensions.',
    score: 8.4, votes: 15000,
    cast: [{ p: 'shameik-moore', character: 'Miles Morales (voice)' }, { p: 'hailee-steinfeld', character: 'Gwen Stacy (voice)' }],
    crew: [],
    related: ['jp-yourname'],
  },
  {
    id: 'us-blueeyesamurai', type: 'tv', title: 'Blue Eye Samurai', lang: 'en', origin: ['US'],
    date: '2023-11-03', epRuntime: 45, genres: [16, 10759, 18], status: 'Returning Series', format: 'Scripted',
    overview: 'In Edo-period Japan, a mixed-race sword master hunts the four men who may be her father.',
    score: 8.6, votes: 600,
    cast: [{ p: 'maya-erskine', character: 'Mizu (voice)' }],
    crew: [],
    seasons: [{ n: 1, start: '2023-11-03', eps: 8, cadenceDays: 0 }],
    related: ['jp-aot'],
  },
  {
    id: 'za-octopus', type: 'movie', title: 'My Octopus Teacher', lang: 'en', origin: ['ZA'],
    date: '2020-09-04', runtime: 85, genres: [99], status: 'Released',
    overview: 'A filmmaker spends a year diving in a South African kelp forest and forms an unlikely bond with an octopus.',
    score: 7.9, votes: 900,
    cast: [{ p: 'craig-foster', character: 'Self' }],
    crew: [{ p: 'pippa-ehrlich', job: 'Director' }],
    related: [],
  },
  {
    id: 'de-dark', type: 'tv', title: 'Dark', lang: 'de', origin: ['DE'],
    date: '2017-12-01', lastAir: '2020-06-27', epRuntime: 55, genres: [80, 18, 9648, 10765], status: 'Ended', format: 'Scripted',
    overview: 'A child\'s disappearance exposes four families in a small German town to a tangled mystery spanning generations.',
    score: 8.4, votes: 6000,
    cast: [{ p: 'louis-hofmann', character: 'Jonas Kahnwald' }, { p: 'lisa-vicari', character: 'Martha Nielsen' }],
    crew: [{ p: 'baran-bo-odar', job: 'Director' }],
    seasons: [{ n: 1, start: '2017-12-01', eps: 10, cadenceDays: 0 }, { n: 2, start: '2019-06-21', eps: 8, cadenceDays: 0 }, { n: 3, start: '2020-06-27', eps: 8, cadenceDays: 0 }],
    related: ['us-breakingbad'],
  },
  {
    id: 'th-badgenius', type: 'movie', title: 'Bad Genius', original: 'ฉลาดเกมส์โกง', lang: 'th', origin: ['TH'],
    date: '2017-05-03', runtime: 130, genres: [53, 18], status: 'Released',
    overview: 'A top student builds a cheating ring for wealthy classmates, then takes the scheme international.',
    score: 7.8, votes: 900,
    cast: [{ p: 'chutimon', character: 'Lynn' }, { p: 'chanon', character: 'Bank' }],
    crew: [{ p: 'nattawut', job: 'Director' }],
    related: ['kr-parasite'],
  },
  {
    id: 'hk-moodforlove', type: 'movie', title: 'In the Mood for Love', original: '花樣年華', lang: 'cn', origin: ['HK'],
    date: '2000-09-29', runtime: 98, genres: [18, 10749], status: 'Released',
    overview: 'In 1962 Hong Kong, two neighbors discover their spouses are having an affair and grow close themselves.',
    score: 8.1, votes: 2500,
    cast: [{ p: 'tony-leung', character: 'Chow Mo-wan' }, { p: 'maggie-cheung', character: 'Su Li-zhen' }],
    crew: [{ p: 'wong-kar-wai', job: 'Director' }],
    related: ['kr-parasite'],
  },
  {
    id: 'kr-reply1988', type: 'tv', title: 'Reply 1988', original: '응답하라 1988', lang: 'ko', origin: ['KR'],
    date: '2015-11-06', lastAir: '2016-01-16', epRuntime: 95, genres: [35, 18], status: 'Ended', format: 'Scripted',
    overview: 'Five families share an alley in Seoul\'s Ssangmun-dong in 1988, as their children grow up together.',
    score: 8.9, votes: 400,
    cast: [{ p: 'lee-hye-ri', character: 'Sung Deok-sun' }, { p: 'ryu-jun-yeol', character: 'Kim Jung-hwan' }, { p: 'park-bo-gum', character: 'Choi Taek' }],
    crew: [{ p: 'shin-won-ho', job: 'Director' }],
    seasons: [{ n: 1, start: '2015-11-06', eps: 20, cadenceDays: 3.5 }],
    related: ['kr-cloy', 'kr-mymister'],
  },
];
