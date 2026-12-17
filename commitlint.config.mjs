export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      ['api', 'web', 'contracts', 'db', 'docker', 'deploy', 'ci', 'deps'],
    ],
    'header-max-length': [2, 'always', 72],
  },
  ignores: [(message) => message.includes('Signed-off-by: dependabot[bot]')],
};
