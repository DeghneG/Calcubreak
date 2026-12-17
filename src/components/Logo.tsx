// CalcuBreak mark: a speedometer ringed by a brake caliper. Uses currentColor; the two caliper
// bolts take --logo-bg so they read as holes on whatever the mark sits on.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="-145 -150 375 300" className={className} role="img" aria-label="CalcuBreak">
      <g fill="currentColor" stroke="none">
      <path d="M0 0L-57.2 33.0A66 66 0 0 1 53.4 -38.8Z"/>
      </g>
      <g fill="none" stroke="currentColor" stroke-linecap="round">
      <circle r="130" stroke-width="22"/>
      <g stroke-width="9"><path d="M-76.6 39.0L-99.8 50.8"/><path d="M-83.8 5.9L-111.7 7.8"/><path d="M-82.2 -25.1L-107.1 -32.7"/><path d="M-68.4 -55.4L-87.0 -70.5"/><path d="M-47.7 -76.3L-59.4 -95.0"/><path d="M-25.4 -88.4L-30.9 -107.7"/><path d="M-4.9 -93.9L-5.9 -111.8"/><path d="M16.7 -94.5L19.4 -110.3"/><path d="M37.5 -92.7L42.0 -103.8"/><path d="M55.1 -88.2L59.4 -95.0"/><path d="M69.5 -80.0L73.5 -84.5"/><path d="M81.5 -70.9L84.5 -73.5"/></g>
      <path d="M0 0L95.5 -69.4" stroke-width="11"/>
      </g>
      <path fill="currentColor" stroke="currentColor" stroke-width="6" stroke-linejoin="round" fillRule="evenodd" d="M170.6 148.3A226 226 0 0 0 170.6 -148.3L126.8 -110.2A168 168 0 0 1 126.8 110.2ZM175.4 -60.9a12 12 0 1 0 24 0a12 12 0 1 0 -24 0ZM175.4 60.9a12 12 0 1 0 24 0a12 12 0 1 0 -24 0Z"/>
      
    </svg>
  );
}
