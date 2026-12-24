import React, { useState } from 'react';

// Minimal local replacement for the hosted @instinct/files UI kit, so the
// page builds and runs standalone (e.g. on Vercel). Same component names and
// props as used in App.tsx; plain semantic HTML + inline styles using the
// --ds-* variables defined in style.css fallbacks.

type Children = { children?: React.ReactNode };

export function FileRouter({ children }: Children) {
    return <>{children}</>;
}

export function FileCard({ children }: Children) {
    return (
        <main
            style={{
                maxWidth: 760,
                margin: '0 auto',
                padding: '24px 20px 48px',
                fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
                color: 'var(--ds-ink, #1a1a1a)',
                background: 'var(--ds-page, #fff)',
            }}
        >
            {children}
        </main>
    );
}

export function Header(props: { title: string; fact?: string; factKnown?: boolean; intro?: string }) {
    return (
        <header style={{ marginBottom: 24 }}>
            <h1 style={{ fontSize: 28, lineHeight: '34px', margin: '0 0 6px' }}>{props.title}</h1>
            {props.fact ? (
                <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--ds-ink-2, #555)' }}>{props.fact}</p>
            ) : null}
            {props.intro ? <p style={{ margin: 0, fontSize: 15, lineHeight: '24px' }}>{props.intro}</p> : null}
        </header>
    );
}

export function Group(props: { label: string; heading?: boolean; children?: React.ReactNode }) {
    return (
        <section style={{ marginBottom: 28 }}>
            <h2
                style={{
                    fontSize: 13,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--ds-ink-2, #555)',
                    margin: '0 0 12px',
                }}
            >
                {props.label}
            </h2>
            {props.children}
        </section>
    );
}

export function Paragraph({ children }: Children) {
    return <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: '22px' }}>{children}</p>;
}

export function Caption({ children }: Children) {
    return (
        <p style={{ margin: '8px 0', fontSize: 12, lineHeight: '18px', color: 'var(--ds-ink-2, #555)' }}>
            {children}
        </p>
    );
}

export function Callout(props: { title?: string; tone?: string; children?: React.ReactNode }) {
    const border =
        props.tone === 'danger'
            ? 'var(--ds-red, #c0392b)'
            : props.tone === 'warning'
              ? 'var(--ds-warn-ink, #8a5a00)'
              : 'var(--ds-teal, #0f766e)';
    return (
        <div
            style={{
                borderLeft: `3px solid ${border}`,
                padding: '8px 12px',
                margin: '0 0 12px',
                background: 'var(--ds-page, #fff)',
            }}
        >
            {props.title ? <strong style={{ display: 'block', fontSize: 14, marginBottom: 4 }}>{props.title}</strong> : null}
            <div style={{ fontSize: 14, lineHeight: '22px' }}>{props.children}</div>
        </div>
    );
}

export function ChoiceRow(props: {
    label: string;
    options: { value: string; label: string }[];
    value: string;
    onChange: (value: string) => void;
}) {
    return (
        <div style={{ margin: '0 0 12px' }}>
            <span
                style={{
                    display: 'block',
                    margin: '0 0 6px',
                    fontSize: 12,
                    color: 'var(--ds-ink-2, #555)',
                }}
            >
                {props.label}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {props.options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        onClick={() => props.onChange(option.value)}
                        aria-pressed={props.value === option.value}
                        style={{
                            padding: '8px 14px',
                            borderRadius: 999,
                            border: `1px solid ${props.value === option.value ? 'var(--ds-teal, #0f766e)' : 'var(--ds-hairline, #ddd)'}`,
                            background: props.value === option.value ? 'var(--ds-teal, #0f766e)' : 'transparent',
                            color: props.value === option.value ? '#fff' : 'inherit',
                            font: 'inherit',
                            fontSize: 14,
                            cursor: 'pointer',
                        }}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function FileButton(props: {
    variant?: 'primary' | 'secondary' | 'ghost';
    compact?: boolean;
    disabled?: boolean;
    onClick?: () => void;
    children?: React.ReactNode;
}) {
    const primary = props.variant === 'primary';
    return (
        <button
            type="button"
            disabled={props.disabled}
            onClick={props.onClick}
            style={{
                padding: props.compact ? '8px 14px' : '11px 18px',
                borderRadius: 8,
                border: `1px solid ${primary ? 'var(--ds-teal, #0f766e)' : 'var(--ds-hairline, #ddd)'}`,
                background: primary ? 'var(--ds-teal, #0f766e)' : 'transparent',
                color: primary ? '#fff' : 'inherit',
                font: 'inherit',
                fontSize: 14,
                fontWeight: primary ? 600 : 400,
                cursor: props.disabled ? 'not-allowed' : 'pointer',
                opacity: props.disabled ? 0.5 : 1,
            }}
        >
            {props.children}
        </button>
    );
}

export function CopyButton(props: { text: string; label?: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <FileButton
            variant="ghost"
            compact
            onClick={() => {
                void navigator.clipboard?.writeText(props.text).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                });
            }}
        >
            {copied ? 'Copied' : (props.label ?? 'Copy')}
        </FileButton>
    );
}

export function Rows({ children }: Children) {
    return <div>{children}</div>;
}

export function Row(props: {
    number?: number;
    name?: string;
    detail?: string;
    value?: string;
    valueKnown?: boolean;
}) {
    return (
        <div
            style={{
                display: 'flex',
                gap: 12,
                padding: '8px 0',
                borderBottom: '1px solid var(--ds-hairline, #eee)',
                fontSize: 13,
                lineHeight: '20px',
            }}
        >
            {props.number != null ? <span style={{ color: 'var(--ds-ink-2, #555)', minWidth: 24 }}>{props.number}</span> : null}
            <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <strong>{props.name}</strong>
                {props.detail ? <span style={{ color: 'var(--ds-ink-2, #555)' }}> · {props.detail}</span> : null}
            </span>
            {props.value ? <span style={{ whiteSpace: 'nowrap' }}>{props.value}</span> : null}
        </div>
    );
}

export function Closing({ children }: Children) {
    return (
        <footer
            style={{
                marginTop: 32,
                paddingTop: 16,
                borderTop: '1px solid var(--ds-hairline, #eee)',
                fontSize: 13,
                lineHeight: '20px',
                color: 'var(--ds-ink-2, #555)',
            }}
        >
            {children}
        </footer>
    );
}
