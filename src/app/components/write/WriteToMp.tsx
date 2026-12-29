'use client';
import { useState, type FormEvent } from 'react';
import { formatCount } from '@/lib/children/format';
import { findMp, type Mp, type MpLookup } from '@/lib/mp';
import styles from './write.module.css';

const PROBLEMS: Record<Exclude<MpLookup['status'], 'found'>, string> = {
  'invalid-postcode': 'Enter a full UK postcode, like SW1A 0AA.',
  'not-found': 'We couldn’t find that postcode. Check it and try again.',
  vacant: 'This constituency has no MP at the moment.',
  unavailable: 'Parliament’s MP lookup isn’t responding. Try again in a few minutes.',
};

function draftMessage(mp: Mp, childCount: number, postcode: string): string {
  const { origin } = window.location;
  return `Dear ${mp.name},

I am your constituent in ${mp.constituency}.

I am writing to send you the names of ${formatCount(childCount)} children killed in Gaza since 7 October 2023. The list comes from Gaza's Ministry of Health and is known to be incomplete.

Read the names: ${origin}/names
Download the full list: ${origin}/names.csv

Please read some of them. Then please tell me what you are doing, as my MP, to protect the children who are still alive.

I look forward to your reply.

Yours sincerely,
[Your name]
[Your address]
${postcode.trim().toUpperCase()}`;
}

export default function WriteToMp({ childCount }: { childCount: number }) {
  const [postcode, setPostcode] = useState('');
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [mp, setMp] = useState<Mp | null>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  const subject = `The names of ${formatCount(childCount)} children killed in Gaza`;
  const hasBlanks = message.includes('[Your name]') || message.includes('[Your address]');

  const search = async (event: FormEvent) => {
    event.preventDefault();
    setSearching(true);
    setProblem(null);
    setMp(null);
    setCopied(null);
    const result = await findMp(postcode);
    setSearching(false);
    if (result.status !== 'found') return setProblem(PROBLEMS[result.status]);
    setMp(result.mp);
    setMessage(draftMessage(result.mp, childCount, postcode));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied('yes');
    } catch (error) {
      console.error('Could not copy the message', error);
      setCopied('failed');
    }
  };

  return (
    <>
      <form className={styles.search} onSubmit={search} noValidate>
        <label htmlFor="postcode">Your postcode</label>
        <div>
          <input
            id="postcode"
            autoComplete="postal-code"
            value={postcode}
            aria-invalid={problem !== null}
            aria-describedby="postcode-note"
            onChange={(event) => setPostcode(event.target.value)}
          />
          <button type="submit" className={styles.primary} disabled={searching}>
            {searching ? 'Finding your MP' : 'Find my MP'}
          </button>
        </div>
        <p id="postcode-note" className={styles.note}>
          Your postcode goes only to UK Parliament’s MP lookup. We don’t store it.
        </p>
        <p role="alert" className={styles.problem}>{problem}</p>
      </form>

      {mp && (
        <section className={styles.letter} aria-labelledby="mp-name">
          <h2 id="mp-name">{mp.name}</h2>
          <p>MP for {mp.constituency}</p>
          <label htmlFor="message">Your email</label>
          <textarea
            id="message"
            rows={20}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              setCopied(null);
            }}
          />
          <p className={styles.note}>
            {hasBlanks
              ? 'Add your name and address. MPs usually only reply to people who live in their constituency.'
              : 'Nothing is sent until you press send in your own email app.'}
          </p>
          <div className={styles.actions}>
            {mp.email && (
              <a
                className={styles.primary}
                href={`mailto:${encodeURIComponent(mp.email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replace(/\r?\n/g, '\r\n'))}`}
              >
                Open in my email app
              </a>
            )}
            <button type="button" onClick={copy}>Copy the message</button>
            <a href="/names.csv" download>Download the list to attach</a>
          </div>
          <p role="status" className={styles.note}>
            {copied === 'yes' && 'Message copied.'}
            {copied === 'failed' && 'Your browser blocked copying. Select the text and copy it yourself.'}
          </p>
          {mp.email ? (
            <p className={styles.note}>Using webmail? Copy the message and send it to {mp.email}.</p>
          ) : (
            <p>
              Parliament doesn’t list an email address for {mp.name}. Copy the message and use{' '}
              <a href="https://members.parliament.uk/members/commons">their contact page</a>.
            </p>
          )}
        </section>
      )}
    </>
  );
}
