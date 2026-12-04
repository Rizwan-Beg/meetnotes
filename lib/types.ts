export type MeetingLens =
  | "general"
  | "sales"
  | "standup"
  | "one_on_one"
  | "interview";

export const LENS_OPTIONS: {
  id: MeetingLens;
  label: string;
  hint: string;
}[] = [
  { id: "general", label: "General", hint: "Balanced summary & actions" },
  { id: "sales", label: "Sales", hint: "Pain points, budget & next steps" },
  { id: "standup", label: "Standup", hint: "Progress, blockers & tasks" },
  { id: "one_on_one", label: "1-on-1", hint: "Feedback, goals & commitments" },
  { id: "interview", label: "Interview", hint: "Strengths, signals & fit" },
];

export type Pin = {
  start_ms: number;
  note?: string;
};

export type Decision = {
  text: string;
  at?: string;
};

export type ActionItem = {
  task: string;
  owner?: string;
  due?: string;
  at?: string;
};

export type FollowUps = {
  email_subject?: string;
  email_body?: string;
  slack_recap?: string;
};

export type SpeakerSummary = {
  speaker: string;
  role_or_focus?: string;
  summary: string;
  key_points?: string[];
};

export type Notes = {
  title?: string;
  summary: string;
  highlights?: string[];
  speaker_summaries?: SpeakerSummary[];
  decisions?: Decision[];
  action_items?: ActionItem[];
  follow_ups?: FollowUps;
  lens?: MeetingLens;
  pins?: Pin[];
  share_token?: string;
};

export type MeetingListItem = {
  id: string;
  title: string | null;
  started_at: string;
  share_token: string | null;
  notes: Notes | null;
};

export const mmss = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

const SPEAKER_PALETTES = [
  "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20",
  "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
  "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
  "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20",
  "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20",
];

export function speakerBadgeClass(speaker: string) {
  if (speaker === "You") {
    return "bg-zinc-900/10 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 border-zinc-900/15 dark:border-white/15";
  }
  let hash = 0;
  for (let i = 0; i < speaker.length; i++) {
    hash = (hash * 31 + speaker.charCodeAt(i)) | 0;
  }
  return SPEAKER_PALETTES[Math.abs(hash) % SPEAKER_PALETTES.length];
}
