import React from 'react';
import {
  parseStructuredMessageBlocks,
  type InlineSpan,
  type MessageBlock,
} from '../shared/voiceSafetyAndWake';

interface FormattedMessageProps {
  text: string;
}

function renderSpan(span: InlineSpan, idx: number): React.ReactNode {
  if (span.type === 'bold') {
    return (
      <strong key={idx} className="font-bold text-slate-900">
        {span.value}
      </strong>
    );
  }
  if (span.type === 'rupee') {
    return (
      <span key={idx} className="font-mono font-bold text-slate-900 tabular-nums">
        {span.value}
      </span>
    );
  }
  if (span.type === 'code') {
    return (
      <code
        key={idx}
        className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800"
      >
        {span.value}
      </code>
    );
  }
  return <React.Fragment key={idx}>{span.value}</React.Fragment>;
}

function renderBlock(block: MessageBlock, idx: number): React.ReactNode {
  if (block.type === 'heading') {
    return (
      <p key={idx} className="text-sm font-bold leading-snug text-slate-900">
        {block.spans.map(renderSpan)}
      </p>
    );
  }
  if (block.type === 'bullet-list') {
    return (
      <ul key={idx} className="space-y-1.5 pl-1">
        {block.items.map((itemSpans, itemIdx) => (
          <li key={itemIdx} className="flex items-start gap-2 leading-relaxed text-slate-800">
            <span
              className="mt-[0.52em] h-1.5 w-1.5 shrink-0 rounded-full bg-[#F97316]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 break-words">{itemSpans.map(renderSpan)}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (block.type === 'ordered-list') {
    return (
      <ol key={idx} className="space-y-1.5 pl-0.5">
        {block.items.map((itemSpans, itemIdx) => (
          <li key={itemIdx} className="flex items-start gap-2 leading-relaxed text-slate-800">
            <span className="mt-0.5 min-w-[1.15rem] shrink-0 font-mono text-xs font-bold text-[#F97316] tabular-nums">
              {itemIdx + 1}.
            </span>
            <span className="min-w-0 flex-1 break-words">{itemSpans.map(renderSpan)}</span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <p key={idx} className="leading-relaxed text-slate-800 break-words">
      {block.spans.map(renderSpan)}
    </p>
  );
}

export const FormattedMessage: React.FC<FormattedMessageProps> = ({ text }) => {
  const blocks = parseStructuredMessageBlocks(text);
  if (blocks.length === 0) return null;
  return <div className="mt-1 space-y-1.5 text-[14px]">{blocks.map(renderBlock)}</div>;
};
