import { PROFILE } from '../data/content';

/** Stretches that get more scroll than their share of the story: the planet breaking, the walk past the jobs, and the gate. */
const SLOW = [{ from: 0.627, to: 0.66, by: 2.8 }, { from: 0.66, to: 0.7, by: 1.9 }, { from: 0.72, to: 0.797, by: 3.6 }, { from: 0.797, to: 0.8035, by: 8 }, { from: 0.8035, to: 0.8075, by: 4 }];
const stretch = (s: number) => SLOW.reduce((sum, k) => sum + Math.min(Math.max(s - k.from, 0), k.to - k.from) * (k.by - 1), s);
const FULL = stretch(1);
/** Scroll length of the whole story, in viewport heights */
export const STORY_VH = Math.round(2600 * FULL);
/** Story moment (0..1) to scroll position (0..1), and back */
export const toScroll = (s: number) => stretch(s) / FULL;
export const toMoment = (p: number) => {
  let x = p * FULL;
  for (const k of SLOW) { if (x <= k.from) return x; const long = (k.to - k.from) * k.by; if (x < k.from + long) return k.from + (x - k.from) / k.by; x -= long - (k.to - k.from); }
  return x;
};

export interface Chapter {
  title: string;
  /** Where the chapter starts on the 0..1 scroll line (also its mark on the rail) */
  at: number;
  /** Window in which its title is on screen */
  show: [number, number];
  stats?: Array<{ value: string; label: string }>;
}

export const CHAPTERS: Chapter[] = [
  { title: 'Raw signal', at: 0.03, show: [0.026, 0.092] },
  { title: 'Manual work\nis over', at: 0.13, show: [0.134, 0.216] },
  { title: 'Teach the\nmachine', at: 0.235, show: [0.238, 0.338] },
  {
    title: 'Projects',
    at: 0.365,
    show: [0.368, 0.404],
    stats: [
      { value: '28', label: 'public repositories' },
      { value: '11,441', label: 'fights in one graph' },
    ],
  },
  { title: 'Experience', at: 0.715, show: [0.7215, 0.7345] },
  {
    title: 'Over to you',
    at: 0.812,
    show: [0.822, 0.888],
    stats: [
      { value: '3.91', label: 'GPA, Udayana University' },
      { value: '2026', label: 'and open for collab' },
    ],
  },
];

/** The 3D object that stands for a project or a job (engine/emblems.ts) */
export type Emblem = 'octagon' | 'paper' | 'companion' | 'garment' | 'phone' | 'chart' | 'spool';

export interface Work {
  name: string;
  stack: string;
  href: string;
  color: string;
  emblem: Emblem;
  show: [number, number];
}

const GH = PROFILE.githubUrl;

/** Names and stacks are taken from the README of each repository. */
export const WORKS: Work[] = [
  { name: 'UFC GraphRAG', stack: 'FAISS · NetworkX · Gemini', href: `${GH}/UFC-GraphRAG`, color: '#3f6bff', emblem: 'octagon', show: [0.41, 0.462] },
  { name: 'News Summarization', stack: 'IndoBERT · IndoT5', href: `${GH}/leveraging-textual-entailment-for-hybrid-summarization`, color: '#17b890', emblem: 'paper', show: [0.468, 0.518] },
  { name: 'RIN', stack: 'Google ADK · LangGraph · Live2D', href: `${GH}/virtual-assistant`, color: '#ff2f6d', emblem: 'companion', show: [0.524, 0.572] },
  { name: 'Fashion Ops', stack: 'FastAPI · PostgreSQL · ETL', href: `${GH}/fashion-ops-dashboard`, color: '#8b6bff', emblem: 'garment', show: [0.578, 0.624] },
];

export interface Job {
  role: string;
  company: string;
  period: string;
  tools: string;
  emblem: Emblem;
  color: string;
  /** Still working there */
  now?: boolean;
  show: [number, number];
}

/** Same roles, employers and dates as TIMELINE in src/data/content.ts, oldest first: the path leads up to today. */
export const JOBS: Job[] = [
  { role: 'Android Developer', company: 'Bangkit Academy', period: '2024', tools: 'Kotlin · Compose · TensorFlow Lite', emblem: 'phone', color: '#ff4a26', show: [0.7385, 0.7515] },
  { role: 'Data Analyst', company: 'PT Indo Apps Solusindo', period: 'Apr – Jun 2026', tools: 'SQL · ETL · Dashboards', emblem: 'chart', color: '#ff4a26', show: [0.7615, 0.7745] },
  { role: 'AI Automation\nSpecialist', company: 'PT In Fashion', period: 'Sep 2026 – now', tools: 'Computer vision · OCR · Docker', emblem: 'spool', color: '#ff2a14', now: true, show: [0.7835, 0.7965] },
];

/** Labels pinned to the ring in chapter three */
export const CALLOUTS = ['NLP & LLMs', 'Computer vision', 'Data engineering', 'Automation'];
export const CALLOUT_WINDOW: [number, number] = [0.284, 0.332];

/** Falling words in the last tunnel */
export const TUNNEL_WORDS = ['PYTORCH', 'GRAPHRAG', 'INDOBERT', 'FASTAPI', 'LANGGRAPH', 'POSTGRES', 'DOCKER', 'SHOPIFY', 'FAISS', 'GEMINI', 'TFLITE', 'CONNECT'];

export const FINALE = { show: [0.928, 0.968] as [number, number], kicker: 'AI engineer · Data · Automation', lines: ['Raw data in.', 'Real work out.'] };
export const FOOTER_AT = 0.982;
