export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'DevTrack Enterprise API',
    version: '1.0.0',
    description:
      'Internal Software Development, Team Management & Proof of Work Platform REST API. Authenticated via HTTP-only session cookie (`devtrack_session`).',
  },
  servers: [{ url: '/api', description: 'DevTrack API Base' }],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'devtrack_session',
      },
    },
  },
  security: [{ cookieAuth: [] }],
  paths: {
    '/health': {
      get: { summary: 'Health check', security: [], responses: { '200': { description: 'OK' } } },
    },
    '/auth/login': {
      post: { summary: 'Authenticate user and set HTTP-only session cookie', security: [], responses: { '200': { description: 'Authenticated' } } },
    },
    '/auth/logout': {
      post: { summary: 'Revoke current session and clear cookie', responses: { '200': { description: 'Logged out' } } },
    },
    '/auth/me': {
      get: { summary: 'Get authenticated user profile, roles, and permissions', responses: { '200': { description: 'User profile' } } },
    },
    '/auth/accept-invitation': {
      post: { summary: 'Accept user invitation and set initial password', security: [], responses: { '200': { description: 'Account activated' } } },
    },
    '/auth/forgot-password': {
      post: { summary: 'Request password reset token', security: [], responses: { '200': { description: 'Reset initiated' } } },
    },
    '/auth/reset-password': {
      post: { summary: 'Reset password using token', security: [], responses: { '200': { description: 'Password updated' } } },
    },
    '/users': {
      get: { summary: 'List users with search and filters (Admin/Team Lead)', responses: { '200': { description: 'Users list' } } },
      post: { summary: 'Invite/create a new user (Admin/Super Admin)', responses: { '201': { description: 'Invitation created' } } },
    },
    '/projects': {
      get: { summary: 'List projects visible to current user', responses: { '200': { description: 'Projects list' } } },
      post: { summary: 'Create a project (Admin/Super Admin)', responses: { '201': { description: 'Project created' } } },
    },
    '/tasks': {
      get: { summary: 'List tasks with filters', responses: { '200': { description: 'Tasks list' } } },
      post: { summary: 'Create task (Admin/Team Lead)', responses: { '201': { description: 'Task created' } } },
    },
    '/tasks/{id}/proofs': {
      get: { summary: 'List proof submissions for task', responses: { '200': { description: 'Proof submissions' } } },
      post: { summary: 'Create draft proof submission with attachments/links', responses: { '201': { description: 'Proof created' } } },
    },
    '/proofs/{id}/submit': {
      post: { summary: 'Submit proof of work for review', responses: { '200': { description: 'Proof submitted' } } },
    },
    '/proofs/{id}/review': {
      post: { summary: 'Review proof submission (Approve, Request Changes, Reject)', responses: { '200': { description: 'Proof reviewed' } } },
    },
    '/work-updates': {
      get: { summary: 'List daily work updates', responses: { '200': { description: 'Work updates' } } },
      post: { summary: 'Submit daily work update', responses: { '201': { description: 'Work update created' } } },
    },
    '/ideas': {
      get: { summary: 'List technical ideas', responses: { '200': { description: 'Ideas list' } } },
      post: { summary: 'Submit a technical idea', responses: { '201': { description: 'Idea created' } } },
    },
    '/reports/daily': {
      get: { summary: 'Daily analytics report (supports ?format=csv|pdf)', responses: { '200': { description: 'Report data' } } },
    },
    '/reports/weekly': {
      get: { summary: 'Weekly analytics report (supports ?format=csv|pdf)', responses: { '200': { description: 'Report data' } } },
    },
    '/reports/monthly': {
      get: { summary: 'Monthly analytics report (supports ?format=csv|pdf)', responses: { '200': { description: 'Report data' } } },
    },
    '/webhooks/github': {
      post: { summary: 'GitHub webhook receiver with HMAC-SHA256 verification', security: [], responses: { '200': { description: 'Event processed' } } },
    },
  },
};
