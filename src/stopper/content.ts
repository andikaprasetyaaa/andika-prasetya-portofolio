const GH = 'https://github.com/andikaprasetyaaa';

export const ME = {
  name: 'Andika Prasetya',
  email: 'andikaprasetyaa@gmail.com',
  github: GH,
  linkedin: 'https://www.linkedin.com/in/andikaprasetya28',
  cv: 'https://drive.google.com/file/d/1ds1m5DI1xfXoVL6_EQa2WoXo65RanzeZ/view?usp=sharing',
};

/** Colours of a place on the page: the wall, the text on it, and the handwriting */
export interface Room { wall: string; ink: string; pen: string }

const DARK = '#17152B', LIGHT = '#FFF6E4', SUN = '#FFD84A';

export const ROOMS: Record<'home' | 'log' | 'collab', Room> = {
  home: { wall: '#A9D4F7', ink: DARK, pen: '#D9230F' },
  log: { wall: '#FF9CC4', ink: DARK, pen: '#B3123F' },
  collab: { wall: '#EE3B2B', ink: LIGHT, pen: SUN },
};

export interface Work {
  slug: string;
  name: string;
  /** Broken into lines for the big title */
  lines: string[];
  /** What it puts an end to */
  stops: string;
  text: string;
  facts: Array<[string, string]>;
  stack: string[];
  repo: string;
  /** What the machine's little screen spells out */
  led: string;
  /** What the film and the toy show */
  alt: string;
  room: Room;
  /** The plastic of its cartridge */
  cart: string;
}

/** Everything said here can be read in the README of the repository */
export const WORKS: Work[] = [
  {
    slug: 'ufc-graphrag', name: 'UFC GraphRAG', lines: ['UFC', 'GraphRAG'], led: 'FIGHT!', repo: `${GH}/UFC-GraphRAG`,
    stops: 'fights that never happened',
    text: 'Ask about a UFC fight and the answer comes from the record, not from memory. It searches twice, by meaning and by exact words, then walks through a graph of fighters and events. Only after that may Gemini write a sentence.',
    facts: [['11,441', 'fights in the graph'], ['2', 'searches, one ranking'], ['3', 'layers of cache']],
    stack: ['LangChain', 'Gemini', 'FAISS', 'BM25', 'NetworkX'],
    alt: 'A toy fighting cage with a graph of fights above it. A glove on a spring punches a pink blob out of the cage.',
    room: { wall: '#EE3B2B', ink: LIGHT, pen: SUN }, cart: '#17152B',
  },
  {
    slug: 'news-summarization', name: 'News Summarization', lines: ['News Sum-', 'marization'], led: 'SNIP', repo: `${GH}/leveraging-textual-entailment-for-hybrid-summarization`,
    stops: 'summaries that make things up',
    text: 'IndoBERT keeps only the sentences an Indonesian news article really supports. IndoT5 then turns those into a short, readable text. This was my thesis at Universitas Udayana.',
    facts: [['IndoBERT', 'picks the sentences'], ['IndoT5', 'rewrites them']],
    stack: ['IndoBERT', 'IndoT5', 'Textual entailment', 'Python'],
    alt: 'Red scissors cut the lower half off a toy newspaper, and the pink blob falls down with it.',
    room: { wall: '#EAE2CF', ink: DARK, pen: '#D9230F' }, cart: '#2F62F0',
  },
  {
    slug: 'rin', name: 'RIN', lines: ['RIN'], led: 'NOPE', repo: `${GH}/virtual-assistant`,
    stops: 'deadlines that make no sense',
    text: 'A voice assistant that joins your video call and hands the work to five agents. One of the five has no other job than arguing back when a plan is not realistic. The voice is made on the laptop itself.',
    facts: [['5', 'agents, one voice'], ['48 kHz', 'speech, made locally'], ['24/7', 'on Telegram']],
    stack: ['Google ADK', 'LangGraph', 'Gemini Live', 'MLX', 'FastAPI', 'React'],
    alt: 'A robot head with a red headset shakes its head at a pink blob that holds up a calendar saying NOW.',
    room: { wall: '#8C72FF', ink: LIGHT, pen: SUN }, cart: '#FFF1D8',
  },
  {
    slug: 'omni-agent', name: 'Omni Agent', lines: ['Omni', 'Agent'], led: '6,488', repo: `${GH}/omni-agent`,
    stops: 'the same skill, copied again',
    text: 'Skills for coding agents lie scattered over dozens of repositories, often copied from one another. This gathers 40 of them, throws out the doubles, checks every licence and sorts what is left into 12 areas.',
    facts: [['6,488', 'skills kept'], ['7,158', 'exact doubles thrown out'], ['40', 'repositories']],
    stack: ['Python', 'Agent skills', 'Claude Code', 'Codex', 'Cursor', 'Gemini CLI'],
    alt: 'A red toolbox with jumping tools. Its hammer flattens two of three identical pink blobs.',
    room: { wall: '#12A56D', ink: LIGHT, pen: SUN }, cart: '#EE3B2B',
  },
  {
    slug: 'fashion-ops', name: 'Fashion Ops', lines: ['Fashion', 'Ops'], led: 'SEW SEW', repo: `${GH}/fashion-ops-dashboard`,
    stops: 'numbers nobody can trace',
    text: 'A clothing factory in software: order, production, quality check, packing, shipping, report. SQL and Python do the counting, and the language model may only put it into words. All of the data is synthetic.',
    facts: [['6', 'steps, order to report'], ['0', 'numbers made up by a model']],
    stack: ['FastAPI', 'PostgreSQL', 'pandas', 'Power BI', 'Docker', 'Gemini'],
    alt: 'A sewing machine stitches the pink blob flat onto a strip of yellow cloth.',
    room: { wall: '#2F62F0', ink: LIGHT, pen: SUN }, cart: '#FF8A1F',
  },
  {
    slug: 'boxing-coach', name: 'Boxing Coach', lines: ['Boxing', 'Coach'], led: 'ROUND 1', repo: `${GH}/boxing-coach-automation`,
    stops: 'training plans with amnesia',
    text: 'The backend of a coach for combat sports. It plans the session, remembers what you really did last week, and looks up a video when an exercise needs explaining.',
    facts: [['3', 'kinds of memory'], ['1', 'plan for every day']],
    stack: ['FastAPI', 'Gemini', 'YouTube Data API', 'PostgreSQL', 'SQLAlchemy'],
    alt: 'Red boxing gloves hit a punching bag with a face until it sees stars.',
    room: { wall: '#8A1C45', ink: LIGHT, pen: '#FF9CC4' }, cart: '#EE3B2B',
  },
  {
    slug: 'store-pulse', name: 'Store Pulse', lines: ['Store', 'Pulse'], led: 'LOOK ONLY', repo: `${GH}/shopify-store-pulse`,
    stops: 'fingers in the cash register',
    text: 'A dashboard that can read a Shopify store and never change it. Grant it a single permission to write and the connection check fails. Gemini explains the figures, but is not allowed to calculate them.',
    facts: [['5', 'permissions to read'], ['0', 'permissions to write']],
    stack: ['Shopify Admin GraphQL', 'FastAPI', 'TypeScript', 'Gemini'],
    alt: 'A small shop with a beating heart on its roof. A padlock lands on the pink blob that sneaks up to it.',
    room: { wall: '#B4E63C', ink: DARK, pen: '#C41F0D' }, cart: '#17152B',
  },
  {
    slug: 'discount-alert', name: 'Discount Alert', lines: ['Discount', 'Alert'], led: '08:00', repo: `${GH}/discount-alert-automation`,
    stops: 'reports sent twice, or never',
    text: 'It checks the orders of a Shopify store, keeps the ones that used the $15 welcome code, and sends one email in the morning. An order only counts as reported once that email is really out.',
    facts: [['30 min', 'between two checks'], ['08:00', 'one email, once a day']],
    stack: ['Python', 'Shopify GraphQL', 'SMTP'],
    alt: 'A $15 tag flies into a mailbox and the flag goes up. The pink blob jumps after it and hits the closed door.',
    room: { wall: '#17BCE4', ink: DARK, pen: '#C41F0D' }, cart: '#FF7FB4',
  },
  {
    slug: 'hate-speech-detection', name: 'Hate Speech Detection', lines: ['Hate Speech', 'Detection'], led: 'SHH!', repo: `${GH}/indoberttweet-hate-speech-detection`,
    stops: 'exactly what it says',
    text: 'Two language models read an Indonesian text and decide whether it is hate speech. A verdict alone is hard to trust, so it also shows how much every single word weighed in it.',
    facts: [['91%+', 'F1 on the validation set'], ['2', 'models compared']],
    stack: ['PyTorch', 'Transformers', 'IndoBERTweet', 'FastAPI', 'Streamlit'],
    alt: 'A megaphone shouts spiky pink words until a cork that says shh plugs it.',
    room: { wall: '#231F3D', ink: LIGHT, pen: '#FF9CC4' }, cart: '#FFF1D8',
  },
  {
    slug: 'aspal-liar', name: 'Aspal Liar', lines: ['Aspal', 'Liar'], led: '3 2 1 GO', repo: `${GH}/balap-kuy`,
    stops: 'nothing. It is a racing game',
    text: 'Street racing in the browser, for up to ten people on one Wi-Fi. One starts the game, the others scan a QR code and drive, on a laptop or a phone. Six arenas, from Neo Jakarta to Bromo Caldera.',
    facts: [['10', 'players on one Wi-Fi'], ['12', 'cars'], ['6', 'arenas']],
    stack: ['three.js', 'WebSocket', 'Node.js', 'JavaScript'],
    alt: 'A blue toy race car drifts around the pink blob and then drives right over it.',
    room: { wall: '#F03A98', ink: LIGHT, pen: SUN }, cart: '#27C4EA',
  },
];

export interface Job { company: string; role: string; from: string; to: string; text: string; note: string }

export const JOBS: Job[] = [
  { company: 'PT In Fashion', role: 'Forward Deployed AI Automation Specialist', from: 'SEP 2026', to: 'NOW', note: 'still here',
    text: 'I work inside a clothing manufacturer, take a problem apart and build the part that fixes it.' },
  { company: 'PT Indo Apps Solusindo', role: 'Data Analyst', from: 'APR 2026', to: 'JUN 2026', note: 'who is about to leave?',
    text: 'Pipelines that move the data by themselves, scores that show which customers are about to leave, and the dashboards on top.' },
  { company: 'Universitas Udayana', role: 'B.Sc. Information Technology, Data Science', from: '2026', to: 'GPA 3.91', note: '3.91!',
    text: 'Deep learning, language models and distributed systems. My thesis keeps Indonesian news summaries from making things up.' },
  { company: 'Bangkit Academy', role: 'Android Developer', from: '2024', to: 'DISTINCTION', note: 'graduated with distinction',
    text: 'Android apps in Kotlin and Compose, with models that run on the phone itself through TensorFlow Lite.' },
];

export const COLLAB: Array<[string, string]> = [
  ['Automation', 'Work that people still do by hand, every day, in the same way.'],
  ['Language', 'Search and assistants that answer from your own documents, and show where they found it.'],
  ['Vision', 'Cameras that know what is in front of them and read what is written on it.'],
  ['Data', 'Pipelines and dashboards with numbers you can trace back.'],
];
