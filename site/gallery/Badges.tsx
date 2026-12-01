import { SHOW_REVIEW } from './data';
import { firstName, statusDef, statusOf, useStatuses, type WorkState } from './workflow';

export default function Badges({ state }: { state: WorkState | null }) {
  const statuses = useStatuses();
  if (!SHOW_REVIEW) return null;
  const status = statusDef(statuses, statusOf(state ?? undefined));
  const label = [firstName(state?.assigneeName, state?.assigneeEmail), status.label].filter(Boolean).join(' · ');
  return (
    <ul className="g-badges" aria-label="Review status">
      <li className={`g-pill g-pill--${status.tone}`} title={state?.assigneeName ?? undefined}>{label}</li>
    </ul>
  );
}
