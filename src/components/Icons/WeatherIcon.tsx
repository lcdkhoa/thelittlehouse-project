/**
 * WeatherIcon — animated SVG weather icon matching the current condition.
 * Renders inline so no external image deps.
 */
"use client";

import type { WeatherCondition } from "@/hooks/useWeather";

interface Props {
  condition: WeatherCondition;
  isDay: boolean;
  size?: number;
  className?: string;
}

export default function WeatherIcon({ condition, isDay, size = 24, className }: Props) {
  const s = size;

  switch (condition) {
    case "clear":
      return isDay ? (
        // Sun
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <circle cx="12" cy="12" r="4.5" fill="#FFB300" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="12"
              y1="3"
              x2="12"
              y2="1"
              stroke="#FFB300"
              strokeWidth="2"
              strokeLinecap="round"
              transform={`rotate(${deg} 12 12)`}
            />
          ))}
          <style>{`
            @keyframes spin-slow { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
            .spin-sun { transform-origin: 12px 12px; animation: spin-slow 12s linear infinite; }
          `}</style>
          <g className="spin-sun">
            {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((deg) => (
              <line
                key={deg}
                x1="12"
                y1="4.5"
                x2="12"
                y2="2.5"
                stroke="#FFD54F"
                strokeWidth="1.5"
                strokeLinecap="round"
                transform={`rotate(${deg} 12 12)`}
              />
            ))}
          </g>
        </svg>
      ) : (
        // Moon
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <path
            d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
            fill="#B0BEC5"
            stroke="#90A4AE"
            strokeWidth="1"
          />
          <circle cx="18" cy="5" r="0.7" fill="#CFD8DC" opacity="0.8" />
          <circle cx="15" cy="2.5" r="0.5" fill="#CFD8DC" opacity="0.6" />
          <circle cx="20" cy="8" r="0.5" fill="#CFD8DC" opacity="0.7" />
        </svg>
      );

    case "partly_cloudy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          {isDay && <circle cx="8" cy="9" r="3.5" fill="#FFB300" />}
          {!isDay && <path d="M10 11A5 5 0 1 1 5 6a3.5 3.5 0 0 0 5 5z" fill="#90A4AE" />}
          <path
            d="M7 15.5a4.5 4.5 0 0 1 0-9 4.5 4.5 0 0 1 8.46 2A3.5 3.5 0 1 1 18.5 15.5Z"
            fill="#E0E0E0"
            stroke="#BDBDBD"
            strokeWidth="0.5"
          />
        </svg>
      );

    case "cloudy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <path
            d="M6 16.5a5 5 0 0 1 0-10 5 5 0 0 1 9.5 2.2A4 4 0 1 1 19 16.5Z"
            fill="#90A4AE"
            stroke="#78909C"
            strokeWidth="0.5"
          />
          <path
            d="M5 19.5a4 4 0 0 1 0-8 4 4 0 0 1 7.6 1.8A3.2 3.2 0 1 1 16 19.5Z"
            fill="#B0BEC5"
            stroke="#90A4AE"
            strokeWidth="0.5"
          />
        </svg>
      );

    case "rainy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <path
            d="M5 13.5a5 5 0 0 1 0-10 5 5 0 0 1 9.5 2.2A4 4 0 1 1 18 13.5Z"
            fill="#78909C"
            stroke="#607D8B"
            strokeWidth="0.5"
          />
          <style>{`
            @keyframes rain-drop { 0%{transform:translateY(-2px);opacity:1} 100%{transform:translateY(5px);opacity:0} }
            .rd1{animation:rain-drop 1s ease-in infinite 0s}
            .rd2{animation:rain-drop 1s ease-in infinite 0.3s}
            .rd3{animation:rain-drop 1s ease-in infinite 0.6s}
            .rd4{animation:rain-drop 1s ease-in infinite 0.15s}
          `}</style>
          <line
            className="rd1"
            x1="7"
            y1="16"
            x2="6"
            y2="19"
            stroke="#42A5F5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            className="rd2"
            x1="11"
            y1="16"
            x2="10"
            y2="19"
            stroke="#42A5F5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            className="rd3"
            x1="15"
            y1="16"
            x2="14"
            y2="19"
            stroke="#42A5F5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            className="rd4"
            x1="9"
            y1="18"
            x2="8"
            y2="21"
            stroke="#64B5F6"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <line
            className="rd2"
            x1="13"
            y1="18"
            x2="12"
            y2="21"
            stroke="#64B5F6"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case "thunderstorm":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <path
            d="M4 12.5a5 5 0 0 1 0-10 5 5 0 0 1 9.5 2.2A4 4 0 1 1 17 12.5Z"
            fill="#546E7A"
            stroke="#455A64"
            strokeWidth="0.5"
          />
          <style>{`
            @keyframes bolt-flash { 0%,100%{opacity:1} 50%{opacity:0.3} }
            .bolt{animation:bolt-flash 1.4s ease-in-out infinite}
          `}</style>
          <polygon
            className="bolt"
            points="12,14 10,19 13,19 11,24 16,17 13,17"
            fill="#FFD600"
            stroke="#FFC107"
            strokeWidth="0.3"
          />
        </svg>
      );

    case "snowy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <path
            d="M5 13.5a5 5 0 0 1 0-10 5 5 0 0 1 9.5 2.2A4 4 0 1 1 18 13.5Z"
            fill="#90A4AE"
            stroke="#78909C"
            strokeWidth="0.5"
          />
          <style>{`
            @keyframes snow { 0%{transform:translateY(-2px);opacity:1} 100%{transform:translateY(5px);opacity:0} }
            .sn1{animation:snow 1.5s ease-in infinite 0s}
            .sn2{animation:snow 1.5s ease-in infinite 0.4s}
            .sn3{animation:snow 1.5s ease-in infinite 0.8s}
          `}</style>
          <text className="sn1" x="5.5" y="18" fontSize="6" fill="#E3F2FD">
            ❄
          </text>
          <text className="sn2" x="10" y="20" fontSize="5" fill="#BBDEFB">
            ❄
          </text>
          <text className="sn3" x="14.5" y="18" fontSize="4" fill="#E3F2FD">
            ❄
          </text>
        </svg>
      );

    case "foggy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <style>{`
            @keyframes fog { 0%,100%{opacity:0.8} 50%{opacity:0.4} }
            .fog-line{animation:fog 3s ease-in-out infinite}
          `}</style>
          <line
            className="fog-line"
            x1="3"
            y1="8"
            x2="21"
            y2="8"
            stroke="#B0BEC5"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            className="fog-line"
            x1="3"
            y1="12"
            x2="18"
            y2="12"
            stroke="#90A4AE"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ animationDelay: "0.5s" }}
          />
          <line
            className="fog-line"
            x1="3"
            y1="16"
            x2="21"
            y2="16"
            stroke="#B0BEC5"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ animationDelay: "1s" }}
          />
          <line
            className="fog-line"
            x1="3"
            y1="20"
            x2="15"
            y2="20"
            stroke="#90A4AE"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ animationDelay: "1.5s" }}
          />
        </svg>
      );

    case "windy":
      return (
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none" className={className}>
          <style>{`
            @keyframes wind { 0%{transform:translateX(0)} 50%{transform:translateX(2px)} 100%{transform:translateX(0)} }
            .wind-line{animation:wind 1.5s ease-in-out infinite}
          `}</style>
          <path
            className="wind-line"
            d="M4 8 Q12 4 18 8"
            stroke="#90A4AE"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="wind-line"
            d="M4 12 Q14 8 20 12"
            stroke="#78909C"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            style={{ animationDelay: "0.3s" }}
          />
          <path
            className="wind-line"
            d="M4 16 Q10 12 16 16"
            stroke="#90A4AE"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            style={{ animationDelay: "0.6s" }}
          />
        </svg>
      );

    default:
      return null;
  }
}
