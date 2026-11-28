// Re-mounted on every navigation: gives each page a short entrance.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-rise">{children}</div>;
}
