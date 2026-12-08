const AgentThinkingLoader = () => (
  <div
    className="flex items-center gap-1.5"
    aria-label="El asistente está pensando"
    role="status"
  >
    <div className="size-1.5 animate-bounce rounded-full bg-amber-200 [animation-delay:-0.3s] [animation-duration:0.70s]" />
    <div className="size-1.5 animate-bounce rounded-full bg-amber-200 [animation-delay:-0.10s] [animation-duration:0.70s]" />
    <div className="size-1.5 animate-bounce rounded-full bg-amber-200 [animation-duration:0.70s]" />
  </div>
)

export default AgentThinkingLoader
