// Netlify: exit 0 skips a build; exit 1 builds.
// Build the production branch and isolated pull-request previews.
const branch = process.env.BRANCH || '';
const context = process.env.CONTEXT || '';
const isProductionBranch = branch === 'main';
const isVisualReview = context === 'deploy-preview';
process.exit(isProductionBranch || isVisualReview ? 1 : 0);
