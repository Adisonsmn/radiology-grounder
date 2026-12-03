import { useState, type FormEvent } from 'react'
import { Input } from '@/components/ui/input'
import { MAX_SENTENCE_CHARS } from '@/lib/api'

interface PhraseSearchProps {
  onSearch: (phrase: string) => void
  disabled: boolean
  searching: boolean
}

/** Grounds one extra phrase; the result is appended as a new card. */
export function PhraseSearch({ onSearch, disabled, searching }: PhraseSearchProps) {
  const [phrase, setPhrase] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!phrase.trim() || disabled) return
    onSearch(phrase)
    setPhrase('')
  }

  return (
    <form onSubmit={submit} className="mt-1 flex flex-col gap-2">
      <label htmlFor="phrase" className="text-sm font-semibold text-text">
        Cari frasa lain
      </label>
      <div className="flex gap-2">
        <Input
          id="phrase"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          maxLength={MAX_SENTENCE_CHARS}
          placeholder="mis. nodul di lobus kanan atas"
          disabled={disabled}
          className="h-11 flex-1 rounded-[10px] border-control-border bg-background px-3 text-[15px] md:text-[15px]"
        />
        <button
          type="submit"
          disabled={disabled || !phrase.trim()}
          className="inline-flex min-h-11 items-center rounded-[10px] bg-accent px-[18px] text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-control-disabled disabled:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {searching ? 'Mencari…' : 'Cari'}
        </button>
      </div>
    </form>
  )
}
