import { useEffect, useState } from 'react';

const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function SystemLoader() {
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setProgress((current) => (current >= 99 ? 1 : current + 1));
    }, 180);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <main className="system-loader" role="status" aria-label="ESHULI TV system loading">
      <div className="system-loader__content">
        <div className="system-loader__project">
          <p className="system-loader__project-name">Automatic School Bell System</p>
          <p className="system-loader__project-credit">Developed by Eshuli Technology Ltd.</p>
        </div>

        <div className="system-loader__visual" aria-hidden="true">
          <svg className="system-loader__rings" viewBox="0 0 280 280">
            <circle className="system-loader__outer-ring" cx="140" cy="140" r="128" />
            <circle className="system-loader__track" cx="140" cy="140" r={RING_RADIUS} />
            <circle
              className="system-loader__progress"
              cx="140"
              cy="140"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress / 100)}
            />
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2 - Math.PI / 2;
              const x = 140 + Math.cos(angle) * 80;
              const y = 140 + Math.sin(angle) * 80;
              const active = index < Math.ceil((progress / 100) * 12);

              return (
                <circle
                  key={index}
                  className={`system-loader__dot${active ? ' system-loader__dot--active' : ''}`}
                  cx={x}
                  cy={y}
                  r="3.5"
                />
              );
            })}
          </svg>
          <div className="system-loader__text">
            <span className="system-loader__percentage">{progress}%</span>
            <span className="system-loader__label">SYSTEM LOADING</span>
          </div>
        </div>

        <div className="system-loader__brand">
          <span className="system-loader__youtube-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M9.5 7.5 17 12l-7.5 4.5z" fill="currentColor" />
            </svg>
          </span>
          <span className="system-loader__brand-text">
            <span className="system-loader__brand-name">ESHULI TV</span>
            <span className="system-loader__brand-caption">ONLINE COLLEGE</span>
          </span>
        </div>
      </div>
    </main>
  );
}
