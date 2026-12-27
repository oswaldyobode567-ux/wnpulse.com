import { useState } from "react";
import { competitionInitials, competitionLogo } from "@/lib/competitionMarks.mjs";

export function CompetitionMark({match, large = false}) {
  const src = competitionLogo(match);
  const [failed, setFailed] = useState(null);
  const size = large ? 32 : 22;
  return <span aria-hidden="true" className={large ? "wp-mark wp-league-mark" : "wp-mark"}>
    {src && failed !== src
      ? <img src={src} width={size} height={size} alt="" className="h-full w-full object-contain"
          decoding="async" loading="lazy" onError={()=>setFailed(src)}/>
      : <svg viewBox="0 0 36 38" className="h-full w-full" data-competition-initials="">
          <path fill="#243754" d="M2 5 18 1l16 4v12c0 10-8 16-16 20C10 33 2 27 2 17Z"/>
          <path stroke="#ff914e" strokeWidth="2.5" d="m8 10 10-2.5L28 10" fill="none"/>
          <text x="18" y="24" fontSize="11.5" fontFamily="Arial,sans-serif" fontWeight="bold"
            fill="white" textAnchor="middle" direction="ltr">{competitionInitials(match)}</text>
        </svg>}
  </span>;
}
