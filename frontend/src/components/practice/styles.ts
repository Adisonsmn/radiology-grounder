// Button classes shared by the two practice modes (same look as the analysis panel).
export const primaryButton =
  'min-h-11 rounded-[10px] bg-accent px-4 text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-control-disabled disabled:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

export const secondaryButton = {
  light:
    'inline-flex min-h-9 items-center rounded-lg border border-control-border bg-background px-3 text-[13px] text-text transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  dark: 'inline-flex min-h-8 items-center rounded-md border border-viewer-control-border px-3 text-[13px] text-viewer-text transition-colors hover:bg-viewer-toggle-active disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link',
}
