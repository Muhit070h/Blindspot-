// All server calls live here, so future features change only this file and a new SQL file.
const sb = supabase.createClient('https://euenkhaxohebjpfzhssh.supabase.co', 'sb_publishable_5EcdUs71G91Kr-_w1nVhxQ_nS-R91U6'); // never the secret key
const must = ({ data, error }) => { if (error) throw error; return data; };
const uid = async () => must(await sb.auth.getUser()).user.id;

const BlindAPI = {
  signUp: async (email, password, name) => must(await sb.auth.signUp({ email, password, options: { data: { name } } })),
  signIn: async (email, password) => must(await sb.auth.signInWithPassword({ email, password })),
  me: async () => must(await sb.from('profiles').select().eq('id', await uid()).single()),
  updateMe: async (changes) => must(await sb.from('profiles').update(changes).eq('id', await uid())),
  findUser: async (code) => must(await sb.rpc('find_user', { c: code }))[0] || null,
  addFriend: async (id) => must(await sb.from('friends').insert({ friend: id })),
  friends: async () => must(await sb.from('friends').select('profiles!friends_friend_fkey(id,code,name,avatar)')).map(r => r.profiles),
  createNetwork: async (name) => must(await sb.from('networks').insert({ name }).select().single()),
  networks: async () => must(await sb.from('networks').select('*, network_members(user_id)')),
  addMember: async (network_id, user_id) => must(await sb.from('network_members').insert({ network_id, user_id })),
  removeMember: async (network_id, user_id) => must(await sb.from('network_members').delete().match({ network_id, user_id })),
  deleteNetwork: async (id) => must(await sb.from('networks').delete().eq('id', id)),

  // visibility: 'public' (friends) | 'network' | 'private'
  async addItem(item, networkIds = []) {
    const row = must(await sb.from('items').insert(item).select().single());
    if (item.visibility === 'network' && networkIds.length)
      must(await sb.from('item_networks').insert(networkIds.map(network_id => ({ item_id: row.id, network_id }))));
    return row;
  },
  addVideo(title, url, visibility, networkIds) { return this.addItem({ kind: 'video', title, url, visibility }, networkIds); },
  async addVoice(file, title, visibility, networkIds, cover) {
    const me = await uid();
    if (window.compressAudio) file = await compressAudio(file);
    if (file.size > 50 * 1024 * 1024) throw new Error('Audio is still over 50 MB');
    const put = async (f) => {
      const path = `${me}/${crypto.randomUUID()}`;
      must(await sb.storage.from('voices').upload(path, f, { contentType: f.type }));
      return path;
    };
    return this.addItem({ kind: 'voice', title, visibility, path: await put(file), cover_path: cover ? await put(cover) : null }, networkIds);
  },
  // my items + everything shared with me; the database does the filtering
  feed: async (kind, from = 0) => must(await sb.from('items').select('*, profiles!items_owner_fkey(code,name,avatar)')
    .eq('kind', kind).order('created_at', { ascending: false }).range(from, from + 29)),
  fileUrl: async (path) => must(await sb.storage.from('voices').createSignedUrl(path, 3600)).signedUrl,
  async deleteItem(item) {
    const files = [item.path, item.cover_path].filter(Boolean);
    if (files.length) must(await sb.storage.from('voices').remove(files));
    must(await sb.from('items').delete().eq('id', item.id));
  }
};
