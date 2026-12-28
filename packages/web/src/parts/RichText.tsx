import { Fragment, memo } from 'react';
import { blocksOf, isBelow, t } from '@sharetable/shared';
import type { Block, Inline } from '@sharetable/shared';
import styles from './RichText.module.css';

type NameOf = (id: string) => string | null;
/** What the marks need to be drawn. `linksBelow`: for text that others wrote. Only addresses below this one become links, everything else stays text. */
interface Drawing { nameOf: NameOf; linksBelow: string | undefined }
/** Formatted text to be read. `nameOf`: names for mentions. `onTick`: the ticks of a list can be set, by line. `linksBelow`: see `Drawing`. */
export const RichText = memo(function RichText({ text, nameOf = () => null, linksBelow, onTick }: { text: string; nameOf?: NameOf; linksBelow?: string; onTick?: (line: number, done: boolean) => void }) {
  return <RichBlocks blocks={blocksOf(text)} nameOf={nameOf} linksBelow={linksBelow} onTick={onTick} />;
});
/** The same for a text whose marks were read elsewhere. */
export function RichBlocks({ blocks, nameOf = () => null, linksBelow, onTick }: { blocks: readonly Block[]; nameOf?: NameOf; linksBelow?: string | undefined; onTick?: ((line: number, done: boolean) => void) | undefined }) {
  const how: Drawing = { nameOf, linksBelow };
  return (
    <div className={styles['rich']}>
      {blocks.map((block, index) => {
        switch (block.as) {
          case 'code': return <pre key={index}><code>{block.text}</code></pre>;
          case 'heading': return <p key={index} role="heading" aria-level={block.level + 2} className={styles[`h${block.level}`]}><Marked parts={block.inside} how={how} /></p>;
          case 'quote': return <blockquote key={index}><Marked parts={block.inside} how={how} /></blockquote>;
          case 'list': {
            const List = block.ordered ? 'ol' : 'ul';
            return (
              <List key={index}>
                {block.items.map(({ inside, done, line }) => (
                  <li key={line} className={done === null ? undefined : styles['tick']}>
                    {done !== null && <input type="checkbox" checked={done} disabled={!onTick} aria-label={plainOf(inside)} onChange={({ target }) => { onTick?.(line, target.checked); }} />}
                    <span><Marked parts={inside} how={how} /></span>
                  </li>
                ))}
              </List>
            );
          }
          default: return <p key={index}><Marked parts={block.inside} how={how} /></p>;
        }
      })}
    </div>
  );
}
const plainOf = (parts: readonly Inline[]): string => parts.map((part) => (typeof part === 'string' ? part : 'inside' in part ? plainOf(part.inside) : 'text' in part ? part.text : '')).join('');
function Marked({ parts, how }: { parts: readonly Inline[]; how: Drawing }) {
  return parts.map((part, index) => {
    if (typeof part === 'string') return <Fragment key={index}>{part}</Fragment>;
    switch (part.as) {
      case 'code': return <code key={index}>{part.text}</code>;
      case 'link':
        if (how.linksBelow !== undefined && !isBelow(part.address, how.linksBelow)) return <Fragment key={index}>{part.text}</Fragment>;
        // no text
        return <a key={index} href={part.address} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>;
      case 'person': return <span key={index} className={styles['person']}>@{how.nameOf(part.id) ?? t('someone')}</span>;
      case 'bold': return <strong key={index}><Marked parts={part.inside} how={how} /></strong>;
      case 'italic': return <em key={index}><Marked parts={part.inside} how={how} /></em>;
      case 'struck': return <s key={index}><Marked parts={part.inside} how={how} /></s>;
    }
  });
}
