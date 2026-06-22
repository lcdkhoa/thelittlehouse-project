/**
 * GET /api/weather
 *
 * Server-side proxy that:
 *  1. Detects the client IP from request headers (x-forwarded-for / x-real-ip)
 *  2. Resolves geolocation via ip-api.com (server → no CORS/403 issues)
 *  3. Fetches current weather via Open-Meteo
 *  4. Returns a unified JSON payload
 *
 * No external API keys required.
 */

import { type NextRequest, NextResponse } from "next/server";

export const runtime = "edge"; // fast, low-latency Edge runtime

interface GeoData {
  status: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
}

interface OpenMeteoResponse {
  current: {
    temperature_2m: number;
    weathercode: number;
    is_day: number;
  };
}

export async function GET(request: NextRequest) {
  try {
    // ── Step 1: Parse query params or fallback to IP Geolocation ───────────
    const { searchParams } = new URL(request.url);
    const latParam = searchParams.get("lat");
    const lonParam = searchParams.get("lon");

    let lat = 10.823;
    let lon = 106.6296;
    let city = "Ho Chi Minh City";
    let country = "Vietnam";

    if (latParam && lonParam) {
      lat = parseFloat(latParam);
      lon = parseFloat(lonParam);
    } else {
      // Resolve client IP
      const xff = request.headers.get("x-forwarded-for");
      const realIp = request.headers.get("x-real-ip");
      let clientIp = xff ? xff.split(",")[0].trim() : (realIp ?? "");

      // Handle loopback or private IP ranges for local development
      const isLocal =
        !clientIp ||
        clientIp === "127.0.0.1" ||
        clientIp === "::1" ||
        clientIp === "localhost" ||
        clientIp.startsWith("192.168.") ||
        clientIp.startsWith("10.") ||
        clientIp.startsWith("172.16.") ||
        clientIp.startsWith("::") ||
        clientIp.startsWith("fe80");

      if (isLocal) {
        // Fallback to a default geolocatable IP in Vietnam for local testing
        clientIp = "113.161.0.1";
      }

      // Build ip-api URL — must use http:// (not https://) for the free tier endpoint
      const geoUrl = `http://ip-api.com/json/${clientIp}?fields=status,city,country,lat,lon`;

      try {
        const geoRes = await fetch(geoUrl, {
          next: { revalidate: 0 },
          signal: AbortSignal.timeout(3000), // 3s timeout to keep it fast
        });

        if (geoRes.ok) {
          const geo: GeoData = await geoRes.json();
          if (geo.status === "success") {
            lat = geo.lat;
            lon = geo.lon;
            city = geo.city;
            country = geo.country;
          }
        }
      } catch (geoError) {
        console.error("IP Geolocation fetch failed, using default:", geoError);
      }
    }

    // ── Step 2: Reverse Geocode with Nominatim (High Accuracy) ─────────────
    try {
      const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`;
      const nominatimRes = await fetch(nominatimUrl, {
        headers: {
          // Nominatim requires a User-Agent to avoid getting 403 Forbidden
          "User-Agent": "mayguy-nextgen-portfolio/1.0 (lcdkhoa)",
        },
        signal: AbortSignal.timeout(3000), // 3s timeout
      });

      if (nominatimRes.ok) {
        const geoData = await nominatimRes.json();
        const addr = geoData.address;
        if (addr) {
          const resolvedCity =
            addr.city ||
            addr.town ||
            addr.village ||
            addr.suburb ||
            addr.county ||
            addr.state ||
            "";
          if (resolvedCity) {
            city = resolvedCity;
          }
          if (addr.country) {
            country = addr.country;
          }
        }
      }
    } catch (nominatimError) {
      console.error("Nominatim reverse geocoding failed:", nominatimError);
      // If Nominatim fails, we keep either IP-resolved values or default values
    }

    // ── Step 3: Open-Meteo weather ─────────────────────────────────────────
    const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
    weatherUrl.searchParams.set("latitude", String(lat));
    weatherUrl.searchParams.set("longitude", String(lon));
    weatherUrl.searchParams.set("current", "temperature_2m,weathercode,is_day");
    weatherUrl.searchParams.set("temperature_unit", "celsius");
    weatherUrl.searchParams.set("forecast_days", "1");

    const weatherRes = await fetch(weatherUrl.toString(), {
      next: { revalidate: 0 },
    });

    if (!weatherRes.ok) {
      return NextResponse.json({ error: "Weather fetch failed" }, { status: 502 });
    }

    const weatherJson: OpenMeteoResponse = await weatherRes.json();
    const { temperature_2m, weathercode, is_day } = weatherJson.current;

    // ── Step 4: Return unified payload ─────────────────────────────────────
    return NextResponse.json(
      {
        lat,
        lon,
        city,
        country,
        temp: Math.round(temperature_2m),
        weathercode,
        isDay: is_day === 1,
      },
      {
        headers: {
          // Browser may cache for 5 min; Next.js edge doesn't re-fetch more
          // than needed. Our client-side hook handles the 15-min window.
          "Cache-Control": "public, max-age=300, s-maxage=300",
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
