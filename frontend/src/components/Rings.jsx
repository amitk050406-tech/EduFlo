// EduFlo's signature: three growth rings for attendance, marks and activities
const RINGS = [['attendance', 'Attendance', 'var(--sun)', 86], ['marks', 'Internal marks', 'var(--mint)', 66], ['activities', 'Activities', 'var(--rose)', 46]];

export default function Rings({ score, parts }) {
  return (
    <div className="rings">
      <svg viewBox="0 0 200 200" role="img" aria-label={`Growth score ${score} out of 100`}>
        {RINGS.map(([key, , color, r]) => {
          const len = 2 * Math.PI * r, v = Math.min(100, parts[key] || 0);
          return (
            <g key={key} transform="rotate(-90 100 100)">
              <circle cx="100" cy="100" r={r} fill="none" stroke={color} strokeOpacity=".18" strokeWidth="14" />
              {v > 0 && <circle className="arc" cx="100" cy="100" r={r} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(len * v) / 100} ${len}`} />}
            </g>
          );
        })}
        <text x="100" y="112" textAnchor="middle" className="score">{score}</text>
      </svg>
      <ul>
        {RINGS.map(([key, label, color]) => (
          <li key={key}><i style={{ background: color }} />{label}<b>{parts[key] == null ? 'No data' : `${parts[key]}%`}</b></li>
        ))}
      </ul>
    </div>
  );
}
