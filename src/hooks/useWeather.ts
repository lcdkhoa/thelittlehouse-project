/**
 * useWeather — fetches client IP geolocation (ip-api.com) then weather
 * data (Open-Meteo). Results are cached in localStorage for 15 minutes
 * to avoid excessive API calls.
 */
"use client";

import { useEffect, useState } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export type WeatherCondition =
  | "clear"
  | "partly_cloudy"
  | "cloudy"
  | "rainy"
  | "thunderstorm"
  | "snowy"
  | "foggy"
  | "windy";

export interface WeatherData {
  temp: number; // Celsius
  condition: WeatherCondition;
  conditionLabel: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  isDay: boolean;
}

interface CachedWeather {
  data: WeatherData;
  cachedAt: number; // epoch ms
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CACHE_KEY = "mg_weather_cache";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

// Open-Meteo WMO weather code → condition + label
// https://open-meteo.com/en/docs#weathervariables
function decodeWeatherCode(
  wmo: number,
  isDay: boolean,
): { condition: WeatherCondition; label: string } {
  if (wmo === 0)
    return { condition: isDay ? "clear" : "clear", label: isDay ? "Clear sky" : "Clear night" };
  if (wmo <= 2) return { condition: "partly_cloudy", label: "Partly cloudy" };
  if (wmo === 3) return { condition: "cloudy", label: "Overcast" };
  if (wmo <= 48) return { condition: "foggy", label: "Foggy" };
  if (wmo <= 57) return { condition: "rainy", label: "Drizzle" };
  if (wmo <= 67) return { condition: "rainy", label: "Rainy" };
  if (wmo <= 77) return { condition: "snowy", label: "Snowy" };
  if (wmo <= 82) return { condition: "rainy", label: "Rain showers" };
  if (wmo <= 86) return { condition: "snowy", label: "Snow showers" };
  if (wmo <= 99) return { condition: "thunderstorm", label: "Thunderstorm" };
  return { condition: "cloudy", label: "Unknown" };
}

// ── Cache helpers ─────────────────────────────────────────────────────────────

function readCache(): WeatherData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed: CachedWeather = JSON.parse(raw);
    if (Date.now() - parsed.cachedAt > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(data: WeatherData): void {
  try {
    const payload: CachedWeather = { data, cachedAt: Date.now() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // storage quota exceeded — silently ignore
  }
}
// ── Fetch pipeline ────────────────────────────────────────────────────────────

async function fetchWeather(lat?: number, lon?: number): Promise<WeatherData> {
  const url =
    lat !== undefined && lon !== undefined ? `/api/weather?lat=${lat}&lon=${lon}` : "/api/weather";

  // Call internal server-side proxy route to avoid CORS / client IP blocks
  const res = await fetch(url, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Weather service currently unavailable");
  }
  const data = await res.json();
  if (data.error) {
    throw new Error(data.error);
  }

  const { condition, label } = decodeWeatherCode(data.weathercode, data.isDay);

  return {
    temp: data.temp,
    condition,
    conditionLabel: label,
    city: data.city,
    country: data.country,
    lat: data.lat,
    lon: data.lon,
    isDay: data.isDay,
  };
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export interface UseWeatherReturn {
  weather: WeatherData | null;
  loading: boolean;
  error: string | null;
}

export function useWeather(): UseWeatherReturn {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      // 1. Try cache first
      const cached = readCache();
      if (cached) {
        if (!cancelled) {
          setWeather(cached);
          setLoading(false);
        }
        return;
      }

      // 2. Local fallback function (IP-based)
      async function runIpFallback() {
        try {
          const data = await fetchWeather();
          if (!cancelled) {
            writeCache(data);
            setWeather(data);
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Weather unavailable");
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      }

      // 3. Request geolocation from browser
      if (typeof window !== "undefined" && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              const data = await fetchWeather(pos.coords.latitude, pos.coords.longitude);
              if (!cancelled) {
                writeCache(data);
                setWeather(data);
              }
            } catch {
              // Fallback to IP-based on error
              await runIpFallback();
            } finally {
              if (!cancelled) setLoading(false);
            }
          },
          async () => {
            // Geolocation denied or failed, run IP-based fallback
            await runIpFallback();
          },
          { timeout: 6000, maximumAge: 5 * 60 * 1000 },
        );
      } else {
        await runIpFallback();
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { weather, loading, error };
}
