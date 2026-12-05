"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const allowedMediaTypes = [
    'image/*',
    'video/*',
    'audio/*',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.*',
    'text/plain',
    'text/csv',
];
const deniedTypes = [
    'image/svg+xml',
    'application/vnd.microsoft.portable-executable',
    'application/x-msdownload',
    'application/x-msdos-program',
    'application/x-executable',
    'application/x-dosexec',
    'application/x-sh',
    'text/x-shellscript',
    'application/x-mach-binary',
];
const config = ({ env }) => ({
    'users-permissions': {
        config: {
            jwtManagement: 'refresh',
            sessions: {
                httpOnly: true,
            },
            register: {
                // "username" est toujours envoyé par l'API Next (= l'email), mais plus
                // demandé à l'utilisateur. On autorise prénom/nom à l'inscription ;
                // les adresses se complètent ensuite depuis la page Compte.
                allowedFields: ['firstName', 'lastName'],
            },
        },
    },
    upload: {
        config: {
            security: {
                allowedTypes: allowedMediaTypes,
                deniedTypes,
            },
        },
    },
    email: {
        config: {
            provider: 'nodemailer',
            providerOptions: {
                host: env('SMTP_HOST', 'ssl0.ovh.net'),
                port: env.int('SMTP_PORT', 465),
                secure: env.bool('SMTP_SECURE', true),
                auth: {
                    user: env('SMTP_USERNAME'),
                    pass: env('SMTP_PASSWORD'),
                },
            },
            settings: {
                defaultFrom: env('SMTP_FROM', 'Peptide House <contact@peptide-house.fr>'),
                defaultReplyTo: env('SMTP_REPLY_TO', 'contact@peptide-house.fr'),
            },
        },
    },
});
exports.default = config;
