"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config = ({ env }) => ({
    host: env('HOST', '0.0.0.0'),
    port: env.int('PORT', 1337),
    // URL publique (HTTPS) : nécessaire derrière le proxy d'Easypanel
    url: env('PUBLIC_URL', 'https://backoffice-peptide-house-cms.8ul9z2.easypanel.host'),
    // Fait confiance au proxy (X-Forwarded-Proto), forme Strapi 5 récente : sans cela, Strapi refuse d'envoyer
    // les cookies sécurisés de session à la connexion (erreur 500 sur /api/auth/local)
    proxy: { koa: true },
    app: {
        keys: env.array('APP_KEYS'),
    },
    webhooks: {
        populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
    },
});
exports.default = config;
