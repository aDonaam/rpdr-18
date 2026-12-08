if (process.env.VERCEL_ENV === "preview") {
  const ref = process.env.SUPABASE_PREVIEW_PROJECT_REF;
  if (!ref || !/^[a-z0-9]{20}$/.test(ref)) {
    throw new Error("Set SUPABASE_PREVIEW_PROJECT_REF to the isolated Supabase project reference.");
  }
  const testApi = `https://${ref}.supabase.co`;
  if (process.env.SUPABASE_URL !== testApi || process.env.NEXT_PUBLIC_SUPABASE_URL !== testApi ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new Error("Preview requires both Data API URLs and keys for the isolated Supabase project.");
  }

  const databaseUrl = URL.parse(process.env.AUTH_DATABASE_URL || "");
  if (!databaseUrl || !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !databaseUrl.hostname.endsWith(".pooler.supabase.com") || databaseUrl.port !== "6543" ||
      databaseUrl.username !== `rr_auth_backend.${ref}` || !databaseUrl.password) {
    throw new Error("Preview requires the isolated project's restricted transaction pooler URL.");
  }
  if (!process.env.AUTH_DATABASE_CA?.includes("-----BEGIN CERTIFICATE-----")) {
    throw new Error("Preview requires the Supabase CA PEM in AUTH_DATABASE_CA.");
  }
  if (!process.env.AUTH_ORIGIN && !/^[a-z0-9-]+\.vercel\.app$/.test(process.env.VERCEL_BRANCH_URL || "")) {
    throw new Error("Expose Vercel system variables for the Git branch origin or set AUTH_ORIGIN explicitly.");
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [{
      // Apply immutable caching to versioned derivatives only.
      source: "/image-previews/:shard([a-f0-9]{2})/:file([a-f0-9]{24}-[1-9][0-9]*\\.webp)",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }];
  },
  experimental: {
    scrollRestoration: false,
  },
};

module.exports = nextConfig;
