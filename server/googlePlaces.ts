import { createClient } from "@supabase/supabase-js";
import type { Request, Response } from "express";

const usage = new Map<string, {
  count: number;
  resetAt: number;
}>();

function allowRequest(userId: string): boolean {
  const now = Date.now();

  for (const [id, entry] of usage) {
    if (entry.resetAt <= now) usage.delete(id);
  }

  const current = usage.get(userId);

  if (!current) {
    usage.set(userId, {
      count: 1,
      resetAt: now + 60000
    });

    return true;
  }

  if (current.count >= 20) return false;

  current.count++;
  return true;
}

export async function searchGooglePlaces(
  req: Request,
  res: Response
) {
  res.setHeader("Cache-Control", "no-store");

  try {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();

    const supabaseUrl =
      process.env.VITE_SUPABASE_URL?.trim();

    const supabaseKey =
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

    if (!apiKey || !supabaseUrl || !supabaseKey) {
      res.status(503).json({
        error: "Places service is not configured."
      });
      return;
    }

    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({
        error: "Authentication required."
      });
      return;
    }

    const token = authorization.slice(7).trim();

    const client = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    });

    const { data, error } = await client.auth.getUser(token);

    if (error || !data.user) {
      res.status(401).json({
        error: "Invalid session."
      });
      return;
    }

    const { data: profile, error: profileError } =
      await client
        .from("rota81_user_profiles")
        .select("account_type, status")
        .eq("user_id", data.user.id)
        .single();

    const { data: isStaff, error: staffError } =
      await client.rpc("rota81_is_staff");

    if (
      profileError ||
      staffError ||
      !profile ||
      profile.status !== "active" ||
      (isStaff !== true && profile.account_type !== "hotel")
    ) {
      res.status(403).json({
        error: "Access denied."
      });
      return;
    }

    const input =
      typeof req.body?.input === "string"
        ? req.body.input.trim()
        : "";

    const sessionToken =
      typeof req.body?.sessionToken === "string"
        ? req.body.sessionToken.trim()
        : "";

    if (
      input.length < 3 ||
      input.length > 150 ||
      !/^[a-zA-Z0-9_-]{16,36}$/.test(sessionToken)
    ) {
      res.status(400).json({
        error: "Invalid search parameters."
      });
      return;
    }

    if (!allowRequest(data.user.id)) {
      res.status(429).json({
        error: "Search limit exceeded."
      });
      return;
    }

    const response = await fetch(
      "https://places.googleapis.com/v1/places:autocomplete",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "suggestions.placePrediction.placeId," +
            "suggestions.placePrediction.text.text"
        },
        body: JSON.stringify({
          input,
          sessionToken,
          languageCode: "tr",
          includedRegionCodes: ["tr"],
          includedPrimaryTypes: ["lodging"]
        }),
        signal: AbortSignal.timeout(10000)
      }
    );

    if (!response.ok) {
      console.warn("Google Places HTTP:", response.status);

      res.status(502).json({
        error: "Google Places request failed."
      });
      return;
    }

    const result = await response.json();

    res.json({
      suggestions: (result.suggestions || [])
        .filter((item: any) => item.placePrediction?.placeId)
        .map((item: any) => ({
          placeId: item.placePrediction.placeId,
          text: item.placePrediction.text?.text || ""
        }))
    });

  } catch {
    res.status(500).json({
      error: "Places service unavailable."
    });
  }
}

export async function getGooglePlaceDetails(
  req: Request,
  res: Response
) {
  res.setHeader("Cache-Control", "no-store");

  try {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
    const url = process.env.VITE_SUPABASE_URL?.trim();
    const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

    if (!apiKey || !url || !key) {
      res.status(503).json({
        error: "Places service is not configured."
      });
      return;
    }

    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({
        error: "Authentication required."
      });
      return;
    }

    const token = authorization.slice(7).trim();

    const client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    });

    const { data, error } = await client.auth.getUser(token);

    if (error || !data.user) {
      res.status(401).json({
        error: "Invalid session."
      });
      return;
    }

    const profile = await client
      .from("rota81_user_profiles")
      .select("account_type, status")
      .eq("user_id", data.user.id)
      .single();

    const staff = await client.rpc("rota81_is_staff");

    if (
      profile.error ||
      staff.error ||
      !profile.data ||
      profile.data.status !== "active" ||
      (staff.data !== true &&
       profile.data.account_type !== "hotel")
    ) {
      res.status(403).json({
        error: "Access denied."
      });
      return;
    }

    const placeId =
      typeof req.body?.placeId === "string"
        ? req.body.placeId.trim()
        : "";

    const sessionToken =
      typeof req.body?.sessionToken === "string"
        ? req.body.sessionToken.trim()
        : "";

    if (
      !/^[a-zA-Z0-9_-]{1,512}$/.test(placeId) ||
      !/^[a-zA-Z0-9_-]{16,36}$/.test(sessionToken)
    ) {
      res.status(400).json({
        error: "Invalid place parameters."
      });
      return;
    }

    if (!allowRequest(data.user.id)) {
      res.status(429).json({
        error: "Search limit exceeded."
      });
      return;
    }

    const endpoint = new URL(
      "https://places.googleapis.com/v1/places/" +
      encodeURIComponent(placeId)
    );

    endpoint.searchParams.set("languageCode", "tr");
    endpoint.searchParams.set("regionCode", "TR");
    endpoint.searchParams.set("sessionToken", sessionToken);

    const response = await fetch(endpoint, {
      headers: {
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": [
          "id",
          "displayName",
          "formattedAddress",
          "addressComponents",
          "location",
          "nationalPhoneNumber",
          "websiteUri",
          "googleMapsUri",
          "attributions"
        ].join(",")
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      console.warn("Google Place Details HTTP:", response.status);

      res.status(502).json({
        error: "Google Place Details request failed."
      });
      return;
    }

    const place = await response.json();

    const components = place.addressComponents || [];

    function component(type: string): string {
      return components.find(
        (item: any) => item.types?.includes(type)
      )?.longText || "";
    }

    res.json({
      placeId: place.id,
      name: place.displayName?.text || "",
      city: component("administrative_area_level_1"),
      district:
        component("administrative_area_level_2") ||
        component("locality"),
      address: place.formattedAddress || "",
      latitude: place.location?.latitude ?? null,
      longitude: place.location?.longitude ?? null,
      phone: place.nationalPhoneNumber || "",
      website: place.websiteUri || "",
      googleMapsUri: place.googleMapsUri || "",
      attributions: place.attributions || []
    });

  } catch {
    res.status(500).json({
      error: "Places service unavailable."
    });
  }
}