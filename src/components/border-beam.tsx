/**
 * Travelling 1.5px border highlight inspired by @dillionverma/border-beam and
 * @appica-dev/border-beam. Keep strictly to the single active scenario or
 * decision card (R-13 glow/accent dose cap).
 */
export function BorderBeam({ active }: { active: boolean }) {
  if (!active) return null;
  return <span aria-hidden="true" className="cr-border-beam" />;
}
