import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-cream text-ink">
      <h1 className="font-display text-3xl font-medium">404</h1>
      <p className="text-ink/70">Page not found.</p>
      <Link to="/" className="btn-primary">
        Back to dashboard
      </Link>
    </div>
  );
}
