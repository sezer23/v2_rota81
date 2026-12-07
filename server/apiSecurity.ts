import type { RequestHandler } from "express";
import {
    createSupabaseUserClient,
    getSupabaseAdmin
} from "./supabaseAdmin.js";

export type ApiScope =
    | "google_places"
    | "ai_test_key"
    | "ai_place_guide"
    | "ai_generate_itinerary"
    | "ai_day_assist"
    | "ai_assistant_stream";

export function protectApi(scope: ApiScope): RequestHandler {
    return async (req, res, next) => {
        try {
            const authorization = req.headers.authorization;

            const match = authorization?.match(
                /^Bearer\s+(\S+)$/i
            );

            if (!match) {
                res.status(401).json({
                    error: "Oturum açmanız gerekiyor."
                });
                return;
            }

            const token = match[1];

            const client = createSupabaseUserClient(token);

            const { data, error } =
                await client.auth.getUser(token);

            if (error || !data.user) {
                res.status(401).json({
                    error: "Oturum geçersiz veya süresi dolmuş."
                });
                return;
            }

            const admin = getSupabaseAdmin();

            const {
                data: profile,
                error: profileError
            } = await admin
                .from("rota81_user_profiles")
                .select("status")
                .eq("user_id", data.user.id)
                .maybeSingle();

            if (profileError) {
                res.status(503).json({
                    error: "Yetkilendirme servisi kullanılamıyor."
                });
                return;
            }

            if (!profile || profile.status !== "active") {
                res.status(403).json({
                    error: "Bu işlem için erişim yetkiniz yok."
                });
                return;
            }

            const {
                data: limit,
                error: limitError
            } = await admin.rpc(
                "rota81_server_check_rate_limit",
                {
                    p_actor_id: data.user.id,
                    p_scope: scope
                }
            );

            if (
                limitError ||
                !limit ||
                typeof limit.allowed !== "boolean"
            ) {
                res.setHeader("Retry-After", "5");

                res.status(503).json({
                    error: "İstek kontrol servisi kullanılamıyor."
                });
                return;
            }

            if (!limit.allowed) {
                const retryAfter = Math.max(
                    1,
                    Math.min(
                        60,
                        Number(limit.retryAfter) || 60
                    )
                );

                res.setHeader(
                    "Retry-After",
                    String(retryAfter)
                );

                res.status(429).json({
                    error: "İstek sınırına ulaştınız. Lütfen biraz bekleyin.",
                    retryAfter
                });
                return;
            }

            res.locals.actorId = data.user.id;

            next();

        } catch {
            res.setHeader("Retry-After", "5");

            res.status(503).json({
                error: "Güvenlik servisi geçici olarak kullanılamıyor."
            });
        }
    };
}