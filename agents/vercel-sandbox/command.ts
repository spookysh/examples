export const vercel = (id: string) => ["sandbox", "exec", "--stdin", id, "--", "bash", "-s"]
