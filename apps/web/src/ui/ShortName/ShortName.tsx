import './ShortName.css';

/** A translated phrase with `{name}` left in it: a long name is cut on the screen only (OCT-1357). */
export function ShortName({ text, name }: { text: string; name: string }) {
  const [before, after] = text.split('{name}');
  return (
    <>
      {before}
      <span className="short-name">{name}</span>
      {after}
    </>
  );
}
