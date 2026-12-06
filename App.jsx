
import React, { useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';
import {
  Heart, MessageCircle, LogOut, ImagePlus, Send,
  UserRound, Home, Search, X, Trash2, RefreshCw
} from 'lucide-react';

const initials = (name = 'S') =>
  name.trim().slice(0, 1).toUpperCase() || 'S';

function Avatar({ profile, large = false }) {
  return profile?.avatar_url ? (
    <img
      className={`avatar ${large ? 'large' : ''}`}
      src={profile.avatar_url}
      alt="Profile"
    />
  ) : (
    <div className={`avatar placeholder ${large ? 'large' : ''}`}>
      {initials(profile?.display_name || profile?.username)}
    </div>
  );
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">S</span>
      <span>SNOBIX<span className="brand-period">.</span></span>
    </div>
  );
}

function SetupScreen() {
  return (
    <main className="setup-page">
      <div className="setup-card">
        <Brand />
        <p className="eyebrow">ONE QUICK SETUP</p>
        <h1>Connect your <span>Supabase project.</span></h1>
        <p className="muted">
          Add your Supabase URL and anon key to your .env file.
        </p>
        <pre>{`VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY`}</pre>
      </div>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [tab, setTab] = useState('home');

  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');

  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [bio, setBio] = useState('');
  const [profileEdit, setProfileEdit] = useState(false);

  const [comments, setComments] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});
  const [openComments, setOpenComments] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const userId = session?.user?.id;

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setNotice(error.message);
      else setSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => setSession(nextSession)
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setPosts([]);
      setComments({});
      return;
    }

    initializeApp();
  }, [userId]);

  async function initializeApp() {
    await loadProfile();
    await loadPosts();
  }

  // Load profile without ambiguous embedded relationships
  async function loadProfile() {
    if (!userId) return;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      setNotice(error.message);
      return;
    }

    if (data) {
      setProfile(data);
      setBio(data.bio || '');
      return;
    }

    const fallback = {
      id: userId,
      username:
        session?.user?.user_metadata?.username ||
        session?.user?.email?.split('@')[0] ||
        'member',
      display_name:
        session?.user?.user_metadata?.display_name || 'New member',
      bio: ''
    };

    const { error: insertError } = await supabase
      .from('profiles')
      .upsert(fallback);

    if (insertError) {
      setNotice(insertError.message);
      return;
    }

    setProfile(fallback);
  }

  // Load posts, profiles and likes separately
  async function loadPosts() {
    const { data: postData, error } = await supabase
      .from('posts')
      .select('id, content, created_at, user_id')
      .order('created_at', { ascending: false })
      .limit(80);

    if (error) {
      console.error(error);
      setNotice('Loading posts failed: ' + error.message);
      return;
    }

    if (!postData?.length) {
      setPosts([]);
      return;
    }

    const ids = [...new Set(postData.map(p => p.user_id))];
    const postIds = postData.map(p => p.id);

    const [
      { data: profileData, error: profileError },
      { data: likeData, error: likeError }
    ] = await Promise.all([
      supabase.from('profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', ids),

      supabase.from('likes')
        .select('post_id, user_id')
        .in('post_id', postIds)
    ]);

    if (profileError) console.error(profileError);
    if (likeError) console.error(likeError);

    const profileMap = Object.fromEntries(
      (profileData || []).map(p => [p.id, p])
    );

    const likesMap = {};

    (likeData || []).forEach(like => {
      if (!likesMap[like.post_id]) likesMap[like.post_id] = [];
      likesMap[like.post_id].push({ user_id: like.user_id });
    });

    setPosts(postData.map(post => ({
      ...post,
      profiles: profileMap[post.user_id] || null,
      likes: likesMap[post.id] || []
    })));
  }

  async function handleAuth(e) {
    e.preventDefault();
    setBusy(true);
    setNotice('');

    try {
      if (authMode === 'signup') {
        const clean = username.toLowerCase().replace(/[^a-z0-9_]/g, '');

        if (!clean) throw new Error('Please enter a valid username.');

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: clean,
              display_name: displayName || clean
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          setNotice('Welcome to SNOBIX!');
        } else {
          setNotice('Account created! Check your email to confirm.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;
      }
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createPost(e) {
    e.preventDefault();

    const content = draft.trim();
    if (!content || busy) return;

    setBusy(true);
    setNotice('');

    try {
      const { error } = await supabase
        .from('posts')
        .insert({
          user_id: userId,
          content
        });

      if (error) throw error;

      setDraft('');
      await loadPosts();
      setNotice('Post published successfully!');
    } catch (err) {
      setNotice('Could not publish post: ' + err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(postId) {
    if (!window.confirm('Delete this post?')) return;

    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('user_id', userId);

    if (error) {
      setNotice(error.message);
      return;
    }

    setPosts(prev => prev.filter(p => p.id !== postId));
    setNotice('Post deleted.');
  }

  async function toggleLike(post) {
    const liked = post.likes.some(l => l.user_id === userId);

    // Optimistic update
    setPosts(prev => prev.map(p => {
      if (p.id !== post.id) return p;

      return {
        ...p,
        likes: liked
          ? p.likes.filter(l => l.user_id !== userId)
          : [...p.likes, { user_id: userId }]
      };
    }));

    try {
      if (liked) {
        const { error } = await supabase
          .from('likes')
          .delete()
          .eq('post_id', post.id)
          .eq('user_id', userId);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('likes')
          .insert({ post_id: post.id, user_id: userId });

        if (error) throw error;
      }
    } catch (err) {
      setNotice('Like failed: ' + err.message);
      await loadPosts();
    }
  }

  async function loadComments(postId) {
    const { data, error } = await supabase
      .from('comments')
      .select('id, post_id, user_id, content, created_at')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });

    if (error) {
      setNotice('Loading comments failed: ' + error.message);
      return;
    }

    const ids = [...new Set((data || []).map(c => c.user_id))];

    let profiles = [];

    if (ids.length) {
      const result = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', ids);

      if (result.error) {
        setNotice(result.error.message);
        return;
      }

      profiles = result.data || [];
    }

    const profileMap = Object.fromEntries(
      profiles.map(p => [p.id, p])
    );

    setComments(prev => ({
      ...prev,
      [postId]: (data || []).map(c => ({
        ...c,
        profile: profileMap[c.user_id] || null
      }))
    }));
  }

  async function toggleComments(postId) {
    const opening = !openComments[postId];

    setOpenComments(prev => ({
      ...prev,
      [postId]: opening
    }));

    if (opening) await loadComments(postId);
  }

  async function createComment(e, postId) {
    e.preventDefault();

    const content = (commentDrafts[postId] || '').trim();
    if (!content) return;

    try {
      const { error } = await supabase
        .from('comments')
        .insert({
          post_id: postId,
          user_id: userId,
          content
        });

      if (error) throw error;

      setCommentDrafts(prev => ({ ...prev, [postId]: '' }));
      await loadComments(postId);
    } catch (err) {
      setNotice('Could not send comment: ' + err.message);
    }
  }

  async function deleteComment(comment) {
    if (!window.confirm('Delete this comment?')) return;

    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('id', comment.id)
      .eq('user_id', userId);

    if (error) {
      setNotice(error.message);
      return;
    }

    await loadComments(comment.post_id);
  }

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);

    try {
      const clean = username.toLowerCase().replace(/[^a-z0-9_]/g, '');

      if (!clean) throw new Error('Enter a valid username.');

      const { error } = await supabase
        .from('profiles')
        .upsert({
          id: userId,
          username: clean,
          display_name: displayName || clean,
          bio
        });

      if (error) throw error;

      setProfileEdit(false);
      await loadProfile();
      await loadPosts();
      setNotice('Profile updated.');
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setNotice('Please choose an image file.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setNotice('Image must be smaller than 5 MB.');
      return;
    }

    setBusy(true);

    try {
      const ext = file.name.split('.').pop().toLowerCase();
      const path = `${userId}/${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, {
          upsert: true,
          contentType: file.type
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage
        .from('avatars')
        .getPublicUrl(path);

      const { error } = await supabase
        .from('profiles')
        .upsert({
          id: userId,
          username: profile?.username || 'member',
          display_name: profile?.display_name || 'Member',
          bio: profile?.bio || '',
          avatar_url: data.publicUrl
        });

      if (error) throw error;

      await loadProfile();
      await loadPosts();
      setNotice('Profile photo updated.');
    } catch (err) {
      setNotice('Upload failed: ' + err.message);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  const visiblePosts = useMemo(() => {
    const q = search.toLowerCase().trim();

    return posts.filter(p =>
      !q ||
      p.content.toLowerCase().includes(q) ||
      p.profiles?.username?.toLowerCase().includes(q) ||
      p.profiles?.display_name?.toLowerCase().includes(q)
    );
  }, [posts, search]);

  if (!isSupabaseConfigured) return <SetupScreen />;

  if (!session) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <Brand />
          <p className="eyebrow">A LITTLE SPACE FOR EVERYONE</p>
          <h1>Share what’s<br /><span>on your mind.</span></h1>
          <p className="muted">
            A simple social space. No noise, just people and posts.
          </p>

          <div className="switcher">
            <button
              className={authMode === 'signin' ? 'active' : ''}
              onClick={() => setAuthMode('signin')}
            >
              Sign in
            </button>
            <button
              className={authMode === 'signup' ? 'active' : ''}
              onClick={() => setAuthMode('signup')}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleAuth} className="auth-form">
            {authMode === 'signup' && <>
              <label>Display name
                <input value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="Your name" />
              </label>
              <label>Username
                <input required value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="your_username" />
              </label>
            </>}

            <label>Email
              <input type="email" required value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com" />
            </label>

            <label>Password
              <input type="password" required minLength={6}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 6 characters" />
            </label>

            <button className="primary full" disabled={busy}>
              {busy ? 'Please wait…' :
                authMode === 'signin' ? 'Sign in' : 'Create account'}
              <span>→</span>
            </button>
          </form>

          {notice && <p className="notice">{notice}</p>}
          <p className="tiny muted">By joining, you agree to be kind.</p>
        </section>
        <footer>developer : snobbi</footer>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <nav>
          <button className={tab === 'home' ? 'selected' : ''}
            onClick={() => setTab('home')}>
            <Home size={19} /> Home
          </button>
          <button className={tab === 'search' ? 'selected' : ''}
            onClick={() => setTab('search')}>
            <Search size={19} /> Explore
          </button>
          <button className={tab === 'profile' ? 'selected' : ''}
            onClick={() => setTab('profile')}>
            <UserRound size={19} /> Profile
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="mini-user">
            <Avatar profile={profile} />
            <div>
              <b>{profile?.display_name || 'Member'}</b>
              <small>@{profile?.username || 'user'}</small>
            </div>
          </div>
          <button className="logout"
            onClick={() => supabase.auth.signOut()}>
            <LogOut size={17} /> Sign out
          </button>
        </div>
      </aside>

      <main className="main-column">
        <header className="mobile-header">
          <Brand />
          <button onClick={() => supabase.auth.signOut()}>
            <LogOut size={18} />
          </button>
        </header>

        {tab === 'profile' ? (
          <section className="content">
            <div className="page-heading">
              <div>
                <p className="eyebrow">YOUR SPACE</p>
                <h1>Profile</h1>
              </div>
              <button className="secondary"
                onClick={() => {
                  setProfileEdit(!profileEdit);
                  setUsername(profile?.username || '');
                  setDisplayName(profile?.display_name || '');
                  setBio(profile?.bio || '');
                }}>
                {profileEdit ? 'Cancel' : 'Edit profile'}
              </button>
            </div>

            <div className="profile-card">
              <Avatar profile={profile} large />

              {!profileEdit ? <>
                <h2>{profile?.display_name}</h2>
                <p className="muted">@{profile?.username}</p>
                <p>{profile?.bio || 'No bio yet.'}</p>

                <label className="upload-button">
                  <ImagePlus size={16} /> Change photo
                  <input type="file" accept="image/*"
                    onChange={uploadAvatar} disabled={busy} />
                </label>
              </> : (
                <form className="profile-form" onSubmit={saveProfile}>
                  <label>Display name
                    <input value={displayName}
                      onChange={e => setDisplayName(e.target.value)} />
                  </label>
                  <label>Username
                    <input value={username}
                      onChange={e => setUsername(e.target.value)} />
                  </label>
                  <label>Bio
                    <textarea value={bio}
                      onChange={e => setBio(e.target.value)}
                      maxLength={160} />
                  </label>
                  <button className="primary" disabled={busy}>
                    Save profile
                  </button>
                </form>
              )}
            </div>
          </section>
        ) : (
          <section className="content">
            <div className="page-heading">
              <div>
                <p className="eyebrow">
                  {tab === 'search' ? 'FIND SOMETHING' : 'YOUR DAILY FEED'}
                </p>
                <h1>{tab === 'search' ? 'Explore' : 'Home'}</h1>
              </div>
              <button className="secondary" onClick={loadPosts}
                title="Refresh posts">
                <RefreshCw size={16} />
              </button>
            </div>

            {tab === 'search' && (
              <div className="search-box">
                <Search size={18} />
                <input value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search posts or usernames…" />
                {search && <button onClick={() => setSearch('')}>
                  <X size={16} />
                </button>}
              </div>
            )}

            {tab === 'home' && (
              <form className="composer" onSubmit={createPost}>
                <Avatar profile={profile} />
                <div className="composer-body">
                  <textarea value={draft}
                    onChange={e => setDraft(e.target.value)}
                    maxLength={500}
                    placeholder="What’s happening? Keep it real…" />
                  <div className="composer-bottom">
                    <span>{draft.length}/500</span>
                    <button className="primary"
                      disabled={busy || !draft.trim()} type="submit">
                      {busy ? 'Posting…' : 'Post'} <Send size={15} />
                    </button>
                  </div>
                </div>
              </form>
            )}

            {notice && <p className="notice">{notice}</p>}

            <div className="feed">
              {visiblePosts.length ? visiblePosts.map(post => (
                <article className="post" key={post.id}>
                  <Avatar profile={post.profiles} />
                  <div className="post-body">
                    <div className="post-meta">
                      <b>{post.profiles?.display_name || 'SNOBIX member'}</b>
                      <span>@{post.profiles?.username || 'member'}</span>
                      <span>· {new Date(post.created_at).toLocaleDateString()}</span>
                    </div>

                    <p>{post.content}</p>

                    <div className="post-actions">
                      <button
                        className={post.likes.some(l => l.user_id === userId) ? 'liked' : ''}
                        onClick={() => toggleLike(post)}>
                        <Heart size={17}
                          fill={post.likes.some(l => l.user_id === userId) ? 'currentColor' : 'none'} />
                        {post.likes.length}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleComments(post.id)}
                        aria-expanded={Boolean(openComments[post.id])}
                        aria-label={openComments[post.id]
                          ? 'بستن کامنت‌ها'
                          : 'مشاهده کامنت‌ها'}
                      >
                        <MessageCircle size={17} />
                        {openComments[post.id]
                          ? 'بستن کامنت‌ها'
                          : `مشاهده کامنت‌ها (${comments[post.id]?.length ?? 0})`}
                      </button>

                      {post.user_id === userId && (
                        <button
                          type="button"
                          onClick={() => deletePost(post.id)}
                          title="Delete post"
                          aria-label="حذف پست"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>

                    {openComments[post.id] && (
                      <div className="comments-area">
                        <form className="comment-form"
                          onSubmit={e => createComment(e, post.id)}>
                          <input
                            type="text"
                            aria-label="نوشتن کامنت"
                            value={commentDrafts[post.id] || ''}
                            onChange={e => setCommentDrafts(prev => ({
                              ...prev,
                              [post.id]: e.target.value
                            }))}
                            placeholder="Write a comment…"
                            maxLength={500}
                          />
                          <button
                            className="primary"
                            type="submit"
                            disabled={!(commentDrafts[post.id] || '').trim()}
                            aria-label="ارسال کامنت"
                          >
                            <Send size={15} />
                            <span>ارسال</span>
                          </button>
                        </form>

                        {(comments[post.id] || []).map(comment => (
                          <div className="comment" key={comment.id}>
                            <Avatar profile={comment.profile} />
                            <div className="comment-body">
                              <b>{comment.profile?.display_name || 'Member'}</b>
                              <p>{comment.content}</p>
                            </div>
                            {comment.user_id === userId && (
                              <button
                                type="button"
                                onClick={() => deleteComment(comment)}
                                title="Delete comment"
                                aria-label="حذف کامنت من"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ))}

                        {comments[post.id]?.length === 0 && (
                          <p className="muted">No comments yet. Be the first!</p>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              )) : (
                <div className="empty">
                  <div className="empty-icon">✳️</div>
                  <h3>It’s quiet here.</h3>
                  <p className="muted">Be the first to share something.</p>
                </div>
              )}
            </div>
          </section>
        )}

        <footer className="app-footer">
          SNOBIX <span>·</span> developer : snobbi
        </footer>
      </main>
    </div>
  );
}
