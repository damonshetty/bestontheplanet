import Link from "next/link";
import { notFound } from "next/navigation";

import { getMethod } from "@/lib/data";
import { modelCardForMethodSlug, modelCardPath } from "@/lib/governance/model-cards";
import { formatUkDate } from "@/lib/format";
import { pageMetadata } from "@/lib/seo";
import { reviewerCreditEnabled } from "@/lib/settings";

type Args = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Args) {
  const { slug } = await params;
  const method = await getMethod(slug);
  if (!method) return {};
  return pageMetadata({
    title: `${method.name} ${method.versionLabel}`,
    description: `Draft scoring method for ${method.categoryName ?? method.name}. Weights are not approved.`,
    path: `/methodology/${method.slug}`,
  });
}

export default async function MethodPage({ params }: Args) {
  const { slug } = await params;
  const method = await getMethod(slug);
  if (!method || !method.config) notFound();
  const config = method.config;
  const card = modelCardForMethodSlug(method.slug);
  const total = config.inputs.reduce((sum, input) => sum + input.weight, 0);
  return (
    <article className="prose">
      <p className="kicker">{method.status}</p>
      <h1 className="page-title">
        {method.name} {method.versionLabel}
      </h1>
      {method.categorySlug ? (
        <p>
          <Link href={`/${method.categorySlug}`}>
            Back to the {method.categoryName} ranking
          </Link>
        </p>
      ) : null}
      {card ? (
        <p>
          <Link href={modelCardPath(card.slug)}>
            Model card for {card.name} {card.version}
          </Link>
        </p>
      ) : null}
      {method.status === "draft" ? (
        <p className="flag">
          Draft. These weights are not approved and this is not a published
          ranking.
        </p>
      ) : null}
      {config.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <h2>Window</h2>
      <p>
        {config.windowMonths} months. Half-life {config.decayHalfLifeMonths}{" "}
        months. Minimum activity {config.minActivity} verified results, of which{" "}
        {config.minRecentActivity} must fall in the most recent{" "}
        {config.recentActivityMonths} months. Coverage below{" "}
        {Math.round(config.minCoverage * 100)}% of the weight stays provisional.
        Inactive after {config.inactiveMonths} months without a counted result.
      </p>
      <h2>Inputs</h2>
      <table className="weights">
        <thead>
          <tr>
            <th>Input</th>
            <th>Block</th>
            <th>Draft weight</th>
          </tr>
        </thead>
        <tbody>
          {config.inputs.map((input) => (
            <tr key={input.key}>
              <td>
                {input.label}
                {input.minTier ? ` (tier ${input.minTier}+)` : ""}
              </td>
              <td>{input.block.replaceAll("_", " ")}</td>
              <td>{Math.round((input.weight / total) * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Site rating</h2>
      <p>
        Elo-style. Initial {config.elo.initial}, K {config.elo.kFactor}, scale{" "}
        {config.elo.scale}. Expected score is 1 / (1 + 10 ^ ((opponent − own) /{" "}
        {config.elo.scale})). K is nudged by event tier and kept between half
        and 1.5 times the base. Head-to-head pairs are applied once, in date
        order, so two rows for the same match do not move the rating twice.
      </p>
      {reviewerCreditEnabled() ? (
        <section className="config-reviews" aria-labelledby="reviewed-by">
          <h2 id="reviewed-by">Config reviewed by</h2>
          {method.reviews.length ? (
            <ul className="reviewers">
              {method.reviews.map((r) => (
                <li key={`${r.name}-${r.version}`}>
                  <strong>{r.name}</strong>
                  {r.role ? `, ${r.role}` : ""}. Reviewed{" "}
                  {r.current
                    ? "this version"
                    : `an earlier version (${r.version})`}
                  {r.date ? ` on ${formatUkDate(r.date)}` : ""}.
                  {r.note ? ` ${r.note}` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Not yet reviewed by an outside expert. If you know this sport well
              and would check the config, get in touch through the About page.
            </p>
          )}
          <p className="meta">
            A review means someone who knows the sport checked the inputs and
            weights. It is not an endorsement by any governing body.
          </p>
        </section>
      ) : null}
      <h2>Changelog</h2>
      <ul>
        {method.changelog.map((entry) => (
          <li key={`${entry.date}-${entry.note}`}>
            {entry.date ? formatUkDate(entry.date) : "Undated"}. {entry.note}
          </li>
        ))}
      </ul>
    </article>
  );
}
