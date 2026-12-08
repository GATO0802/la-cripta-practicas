'use client'

import { ChangeEvent, FormEvent, useRef, useState } from 'react'
import { FileUp, Search } from 'lucide-react'
import { toast } from 'sonner'

import { searchKnowledgeAPI, uploadKnowledgeDocumentAPI } from '@/api/os'
import { Button } from '@/components/ui/button'
import { useStore } from '@/store'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

const KnowledgeLibrary = () => {
  const selectedEndpoint = useStore((state) => state.selectedEndpoint)
  const authToken = useStore((state) => state.authToken)
  const inputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [query, setQuery] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState<
    Array<{ filename: string; chunk: number | string | null; content: string }>
  >([])
  const [hasSearched, setHasSearched] = useState(false)

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error('El archivo supera el límite de 10 MB.')
      return
    }

    setIsUploading(true)
    try {
      const result = await uploadKnowledgeDocumentAPI(
        selectedEndpoint,
        file,
        authToken
      )
      toast.success(
        `${result.filename} se indexó con fragmentos de ${result.chunk_size_chars} caracteres y ${result.chunk_overlap_chars} de solapamiento.`
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Error al indexar el documento.'
      )
    } finally {
      setIsUploading(false)
    }
  }

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const searchQuery = query.trim()
    if (!searchQuery) {
      toast.error('Escribe qué información quieres encontrar.')
      return
    }

    setIsSearching(true)
    setHasSearched(false)
    try {
      const response = await searchKnowledgeAPI(
        selectedEndpoint,
        searchQuery,
        authToken
      )
      setResults(response.results)
      setHasSearched(true)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Error al buscar documentos.'
      )
    } finally {
      setIsSearching(false)
    }
  }

  return (
    <section className="flex w-full flex-col gap-2 rounded-xl border border-primary/10 bg-white/[0.025] p-3">
      <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
        Base de conocimiento
      </div>
      <p className="text-[11px] leading-relaxed text-slate-400">
        Agrega PDF, TXT o MD (máximo 10 MB y 100 000 caracteres). Fragmentos de
        1000 caracteres con 150 de solapamiento.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
        className="sr-only"
        aria-label="Seleccionar documento para la base de conocimiento"
        onChange={handleFile}
        disabled={isUploading}
      />
      <Button
        type="button"
        variant="outline"
        className="h-9 w-full rounded-lg border-primary/15 text-xs"
        disabled={isUploading}
        onClick={() => inputRef.current?.click()}
      >
        <FileUp className="size-4" aria-hidden="true" />
        {isUploading ? 'Indexando documento...' : 'Subir documento'}
      </Button>
      <form className="flex gap-1" onSubmit={handleSearch}>
        <input
          value={query}
          maxLength={300}
          aria-label="Buscar en la base de conocimiento"
          placeholder="Probar recuperación..."
          className="min-w-0 flex-1 rounded-lg border border-primary/15 bg-background px-2 text-xs text-primary outline-none placeholder:text-slate-500 focus:border-amber-200/60"
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="submit"
          variant="outline"
          size="icon"
          aria-label="Buscar pasajes relevantes"
          disabled={isSearching}
        >
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </form>
      {hasSearched && (
        <div
          className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-primary/10 bg-black/10 p-2"
          aria-live="polite"
        >
          {results.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              No se encontraron pasajes relevantes.
            </p>
          ) : (
            results.map((result, index) => (
              <article
                key={`${result.filename}-${result.chunk ?? index}`}
                className="space-y-1 border-b border-white/10 pb-2 last:border-0 last:pb-0"
              >
                <h4 className="text-[10px] font-semibold text-amber-100">
                  {result.filename}
                  {result.chunk ? ` · fragmento ${result.chunk}` : ''}
                </h4>
                <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-slate-300">
                  {result.content}
                </p>
              </article>
            ))
          )}
        </div>
      )}
    </section>
  )
}

export default KnowledgeLibrary
