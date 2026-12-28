export default import.meta.glob<string>('../topics/fr/*.md', { query: '?raw', import: 'default', eager: true });
