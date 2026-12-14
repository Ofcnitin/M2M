import { OperatorContact } from "@/components/OperatorContact";

export const metadata = { title: "Community & Content Guidelines" };
export default function Guidelines() {
  return (
    <section className="neu mx-auto mt-6 max-w-2xl p-8">
      <h1 className="text-2xl font-bold">Community &amp; Content Guidelines</h1>
      <p className="mt-3 rounded bg-yellow-100 p-3 text-sm text-black"><strong>Draft — needs legal review before public launch.</strong> This page is a placeholder summary of how M2M already works. It is not legal advice and makes no compliance claims. Version 2026-12-14.1.</p>
      <div className="mt-4 grid gap-3 text-sm leading-relaxed">
        <p>Publish only work you own or are licensed to publish, and rate it accurately (Everyone, Teen or Mature 18+) with the right content warnings.</p>
        <p>Not allowed: sexual content involving minors, non-consensual sexual content, explicit pornography, content that incites violence or harassment, and spam or impersonation.</p>
        <p>Be respectful in comments. Use the report buttons for content that breaks these rules; moderators can remove content and suspend accounts, and every moderation action is logged.</p>
        <p>Copyright complaints go through the <a className="underline" href="/copyright">copyright page</a>.</p>
        <OperatorContact />
      </div>
    </section>
  );
}
