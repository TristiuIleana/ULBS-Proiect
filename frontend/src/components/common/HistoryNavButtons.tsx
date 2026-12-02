import { useNavigate } from 'react-router';

export function HistoryNavButtons() {
  const navigate = useNavigate();

  return <nav className="history-nav" aria-label="Istoric navigare">
    <button type="button" className="secondary-button" aria-label="Înapoi" title="Înapoi"
      onClick={() => navigate(-1)}>←</button>
    <button type="button" className="secondary-button" aria-label="Înainte" title="Înainte"
      onClick={() => navigate(1)}>→</button>
  </nav>;
}
