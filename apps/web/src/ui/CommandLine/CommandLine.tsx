import { Fragment, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useT } from '../../i18n';
import './CommandLine.css';

/** A shell command in mono with a copy button; wraps at spaces (OCT-244 1.2), inside a word only if it is longer than a line. */
export function CommandLine({
  command,
  onCopy,
}: {
  command: string;
  /** After a successful copy. */
  onCopy?: () => void;
}) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="command-line">
      <code className="command-line__text">
        {/* A word breaks inside (at "-" too) only if longer than a line; the plain spaces between keep the selection equal to the command. */}
        {command.split(' ').map((word, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span className="command-line__word">{word}</span>
          </Fragment>
        ))}
      </code>
      <button
        type="button"
        className="command-line__copy"
        aria-label={t(copied ? 'setup.wizard.copied' : 'setup.wizard.copy')}
        onClick={() =>
          // No clipboard (webview, http): the command stays selectable by hand.
          navigator.clipboard?.writeText(command).then(
            () => {
              setCopied(true);
              onCopy?.();
            },
            () => {},
          )
        }
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
    </div>
  );
}
