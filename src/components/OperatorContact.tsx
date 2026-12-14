import { OPERATOR } from "@/lib/operator";

export function OperatorContact() {
  return (
    <section className="neu-in grid gap-2 rounded-lg p-4 text-sm" aria-label="Operator contact details">
      <h2 className="font-semibold">Operator and contact</h2>
      <p>{OPERATOR.description}</p>
      <p>Nick Cartos currently handles operator and grievance enquiries.</p>
      <p>Email: <a className="underline" href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a></p>
      <p>Instagram: <a className="underline" href={OPERATOR.instagramUrl} target="_blank" rel="noreferrer">@{OPERATOR.instagram}</a></p>
      <p className="text-mute">{OPERATOR.addressNotice}</p>
      <p className="text-mute">Grievances are handled through the email contact above. The current policy target is acknowledgement within 24 hours and resolution within 7 days where that timeframe applies.</p>
    </section>
  );
}
