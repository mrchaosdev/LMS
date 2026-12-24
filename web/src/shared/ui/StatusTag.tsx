const TONE = {
  ok: "bg-selected text-ink",
  wait: "bg-signal text-ink",
  bad: "bg-bad text-paper",
  neutral: "border border-control text-ink",
} as const;

export function StatusTag({ tone, children }: { tone: keyof typeof TONE; children: string }) {
  return <span className={`inline-block rounded-field px-2 py-1 text-table font-semibold ${TONE[tone]}`}>{children}</span>;
}
