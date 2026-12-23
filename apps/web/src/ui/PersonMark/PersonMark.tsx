import './PersonMark.css';

/** A circle with the name's first letter; decorative, the name always stands next to it (OCT-1221). */
export function PersonMark({
  name,
  large = false,
}: {
  name: string;
  /** Above the name on the person's own screen and in the confirmation. */
  large?: boolean;
}) {
  return (
    <span
      className={`person-mark${large ? ' person-mark--large' : ''}`}
      aria-hidden="true"
    >
      {[...name][0]?.toUpperCase()}
    </span>
  );
}
