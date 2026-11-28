/* Inner page header: orange kicker, serif headline, a mono lead. Leaves room for the floating header bar. */
export function PageHead({ kicker, title, lead, children }: { kicker: string; title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="pb-10 pt-32 sm:pt-40">
      <div className="wrap">
        <p className="kick boot-2">{kicker}</p>
        <h1 className="disp h-xl boot mt-5 max-w-[960px]">{title}</h1>
        {lead ? <div className="lead boot-3 mt-5 max-w-[800px]">{lead}</div> : null}
        {children}
      </div>
    </section>
  );
}
