// IndexedDB Database Configuration
const DB_NAME = 'SmartNotesDB';
const DB_VERSION = 3; // Increased version for schema update
let db = null;

// Initialize Database
function initDatabase() {
    return new Promise((resolve, reject) => {
        if (db) {
            resolve(db);
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = function(event) {
            console.error('Database error:', event.target.error);
            reject(event.target.error);
        };

        request.onsuccess = function(event) {
            db = event.target.result;
            console.log('Database opened successfully');
            resolve(db);
        };

        request.onupgradeneeded = function(event) {
            console.log('Database upgrade needed');
            const database = event.target.result;

            // Create notes store with user_id
            if (!database.objectStoreNames.contains('notes')) {
                const notesStore = database.createObjectStore('notes', { 
                    keyPath: 'id', 
                    autoIncrement: true 
                });
                notesStore.createIndex('title', 'title', { unique: false });
                notesStore.createIndex('category_id', 'category_id', { unique: false });
                notesStore.createIndex('is_favorite', 'is_favorite', { unique: false });
                notesStore.createIndex('created_at', 'created_at', { unique: false });
                notesStore.createIndex('updated_at', 'updated_at', { unique: false });
                notesStore.createIndex('archived', 'archived', { unique: false });
                notesStore.createIndex('user_id', 'user_id', { unique: false }); // NEW INDEX
                console.log('Notes store created with user_id index');
            }

            // Create categories store with user_id
            if (!database.objectStoreNames.contains('categories')) {
                const categoriesStore = database.createObjectStore('categories', { 
                    keyPath: 'id', 
                    autoIncrement: true 
                });
                categoriesStore.createIndex('name', 'name', { unique: false });
                categoriesStore.createIndex('user_id', 'user_id', { unique: false }); // NEW INDEX
                console.log('Categories store created');
            }

            // Create admin store
            if (!database.objectStoreNames.contains('admin')) {
                console.log('Creating admin store...');
                const adminStore = database.createObjectStore('admin', { 
                    keyPath: 'id' 
                });
                console.log('Admin store created successfully');
            }

            // Create users store
            if (!database.objectStoreNames.contains('users')) {
                console.log('Creating users store...');
                const usersStore = database.createObjectStore('users', { 
                    keyPath: 'id' 
                });
                usersStore.createIndex('email', 'email', { unique: true });
                console.log('Users store created successfully');
            }
        };
    });
}

// User Management Functions
function initUsers() {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readwrite');
            const store = transaction.objectStore('users');
            const request = store.get('default_user');
            
            request.onsuccess = function(event) {
                const user = event.target.result;
                
                if (!user) {
                    // Create default demo user
                    const defaultUser = {
                        id: 'default_user',
                        email: 'demo@smartnotes.com',
                        password: 'demo123',
                        name: 'Demo User',
                        created_at: new Date().toISOString(),
                        last_login: new Date().toISOString()
                    };
                    
                    const addRequest = store.add(defaultUser);
                    addRequest.onsuccess = () => {
                        console.log('Default user account created');
                        resolve(defaultUser);
                    };
                    addRequest.onerror = (e) => reject(e.target.error);
                } else {
                    resolve(user);
                }
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function registerUser(userData) {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readwrite');
            const store = transaction.objectStore('users');
            
            // Check if user already exists
            const emailIndex = store.index('email');
            const checkRequest = emailIndex.get(userData.email);
            
            checkRequest.onsuccess = function(event) {
                const existingUser = event.target.result;
                
                if (existingUser) {
                    resolve({ success: false, error: 'User with this email already exists' });
                    return;
                }
                
                // Create new user
                const newUser = {
                    id: 'user_' + Date.now(),
                    email: userData.email,
                    password: userData.password,
                    name: userData.name,
                    created_at: new Date().toISOString(),
                    last_login: new Date().toISOString()
                };
                
                const addRequest = store.add(newUser);
                addRequest.onsuccess = async () => {
                    // Create default categories for this user
                    await createUserDefaultCategories(newUser.id);
                    
                    resolve({ success: true, user: newUser });
                };
                addRequest.onerror = (e) => reject(e.target.error);
            };
            
            checkRequest.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function loginUser(email, password) {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readonly');
            const store = transaction.objectStore('users');
            const emailIndex = store.index('email');
            const request = emailIndex.get(email);
            
            request.onsuccess = function(event) {
                const user = event.target.result;
                
                if (user && user.password === password) {
                    // Update last login
                    user.last_login = new Date().toISOString();
                    const updateTransaction = db.transaction(['users'], 'readwrite');
                    const updateStore = updateTransaction.objectStore('users');
                    updateStore.put(user);
                    
                    resolve({ success: true, user: user });
                } else {
                    resolve({ success: false, error: 'Invalid email or password' });
                }
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function setUserSession(user) {
    console.log('Setting user session:', user.email);
    if (user) {
        localStorage.setItem('currentUser', JSON.stringify(user));
        localStorage.setItem('userLoginTime', new Date().toISOString());
    } else {
        localStorage.removeItem('currentUser');
        localStorage.removeItem('userLoginTime');
    }
}

function getCurrentUser() {
    const userData = localStorage.getItem('currentUser');
    const loginTime = localStorage.getItem('userLoginTime');
    
    if (!userData || !loginTime) {
        return null;
    }
    
    // Check if session is expired (30 days)
    const loginDate = new Date(loginTime);
    const now = new Date();
    const daysDiff = (now - loginDate) / (1000 * 60 * 60 * 24);
    
    if (daysDiff < 30) {
        return JSON.parse(userData);
    } else {
        // Session expired
        setUserSession(null);
        return null;
    }
}

function logoutUser() {
    setUserSession(null);
    setAdminSession(false); // Also clear admin session
}

// Create default categories for a specific user
function createUserDefaultCategories(userId) {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const defaultCategories = [
                { name: 'Personal', color: '#3498db', user_id: userId },
                { name: 'Work', color: '#2ecc71', user_id: userId },
                { name: 'Ideas', color: '#9b59b6', user_id: userId },
                { name: 'Study', color: '#e74c3c', user_id: userId },
                { name: 'Projects', color: '#f39c12', user_id: userId }
            ];

            const transaction = db.transaction(['categories'], 'readwrite');
            const store = transaction.objectStore('categories');
            
            defaultCategories.forEach(category => {
                store.add(category);
            });
            
            transaction.oncomplete = function() {
                resolve(defaultCategories);
            };
            
            transaction.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// Admin Operations
function initAdmin() {
    return new Promise(async (resolve, reject) => {
        try {
            console.log('Initializing admin...');
            await initDatabase();
            
            const transaction = db.transaction(['admin'], 'readwrite');
            const store = transaction.objectStore('admin');
            const request = store.get('admin_account');
            
            request.onsuccess = function(event) {
                const admin = event.target.result;
                console.log('Admin found:', admin);
                
                if (!admin) {
                    const defaultAdmin = {
                        id: 'admin_account',
                        email: 'admin@smartnotes.com',
                        password: 'admin123',
                        created_at: new Date().toISOString()
                    };
                    
                    console.log('Creating default admin:', defaultAdmin);
                    const addRequest = store.add(defaultAdmin);
                    addRequest.onsuccess = () => {
                        console.log('Default admin account created successfully');
                        resolve(defaultAdmin);
                    };
                    addRequest.onerror = (e) => {
                        console.error('Error creating admin:', e.target.error);
                        reject(e.target.error);
                    };
                } else {
                    console.log('Admin account already exists');
                    resolve(admin);
                }
            };
            
            request.onerror = function(event) {
                console.error('Error accessing admin store:', event.target.error);
                reject(event.target.error);
            };
            
        } catch (error) {
            console.error('Error in initAdmin:', error);
            reject(error);
        }
    });
}

function verifyAdmin(email, password) {
    return new Promise(async (resolve, reject) => {
        try {
            console.log('Verifying admin:', email);
            await initDatabase();
            
            const transaction = db.transaction(['admin'], 'readonly');
            const store = transaction.objectStore('admin');
            const request = store.get('admin_account');
            
            request.onsuccess = function(event) {
                const admin = event.target.result;
                console.log('Admin from DB:', admin);
                
                if (admin && admin.email === email && admin.password === password) {
                    console.log('Admin verification SUCCESS');
                    resolve({ success: true, admin: admin });
                } else {
                    console.log('Admin verification FAILED');
                    resolve({ success: false, error: 'Invalid email or password' });
                }
            };
            
            request.onerror = function(event) {
                console.error('Error verifying admin:', event.target.error);
                reject(event.target.error);
            };
            
        } catch (error) {
            console.error('Error in verifyAdmin:', error);
            reject(error);
        }
    });
}

function setAdminSession(isLoggedIn) {
    console.log('Setting admin session:', isLoggedIn);
    if (isLoggedIn) {
        localStorage.setItem('adminLoggedIn', 'true');
        localStorage.setItem('adminLoginTime', new Date().toISOString());
        console.log('Admin login time set');
    } else {
        localStorage.removeItem('adminLoggedIn');
        localStorage.removeItem('adminLoginTime');
        console.log('Admin session cleared');
    }
}

function getAdminSession() {
    const isLoggedIn = localStorage.getItem('adminLoggedIn') === 'true';
    const loginTime = localStorage.getItem('adminLoginTime');
    
    if (!isLoggedIn || !loginTime) {
        return false;
    }
    
    // Check if session is expired (24 hours)
    const loginDate = new Date(loginTime);
    const now = new Date();
    const hoursDiff = (now - loginDate) / (1000 * 60 * 60);
    
    if (hoursDiff < 24) {
        return true;
    } else {
        // Session expired
        setAdminSession(false);
        return false;
    }
}

// User-Specific Note Operations
function saveNote(note, userId = getCurrentUser()?.id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!userId) {
                reject(new Error('User not authenticated'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readwrite');
            const store = transaction.objectStore('notes');
            
            const now = new Date().toISOString();
            if (!note.id) {
                note.created_at = now;
                note.updated_at = now;
                note.user_id = userId; // Add user ID to note
            } else {
                note.updated_at = now;
            }
            
            const request = note.id ? store.put(note) : store.add(note);
            
            request.onsuccess = function(event) {
                if (note.id) {
                    resolve(note);
                } else {
                    const newNote = { ...note, id: event.target.result };
                    resolve(newNote);
                }
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function getAllNotes(userId = getCurrentUser()?.id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!userId) {
                reject(new Error('User not authenticated'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readonly');
            const store = transaction.objectStore('notes');
            const request = store.getAll();
            
            request.onsuccess = function(event) {
                const allNotes = event.target.result;
                // Filter notes by current user
                const userNotes = allNotes.filter(note => note.user_id === userId);
                userNotes.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
                resolve(userNotes);
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function getNote(id, userId = getCurrentUser()?.id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!userId) {
                reject(new Error('User not authenticated'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readwrite');
            const store = transaction.objectStore('notes');
            const request = store.get(parseInt(id));
            
            request.onsuccess = function(event) {
                const note = event.target.result;
                if (note && note.user_id === userId) {
                    resolve(note);
                } else {
                    reject(new Error('Note not found or access denied'));
                }
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// Admin function to get all notes (for admin dashboard)
function getAllNotesAdmin() {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                reject(new Error('Admin access required'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readonly');
            const store = transaction.objectStore('notes');
            const request = store.getAll();
            
            request.onsuccess = function(event) {
                const notes = event.target.result;
                notes.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
                resolve(notes);
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function deleteNoteAdmin(id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                resolve({ success: false, error: 'Admin privileges required to delete notes' });
                return;
            }
            
            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readwrite');
            const store = transaction.objectStore('notes');
            const request = store.delete(parseInt(id));
            
            request.onsuccess = function(event) {
                resolve({ success: true, message: 'Note deleted successfully' });
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function deleteNoteById(id, userId = getCurrentUser()?.id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!userId) {
                reject(new Error('User not authenticated'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['notes'], 'readwrite');
            const store = transaction.objectStore('notes');
            const getRequest = store.get(parseInt(id));
            
            getRequest.onsuccess = function(event) {
                const note = event.target.result;
                if (note && note.user_id === userId) {
                    note.archived = true;
                    note.updated_at = new Date().toISOString();
                    
                    const updateRequest = store.put(note);
                    updateRequest.onsuccess = () => {
                        resolve({ success: true, message: 'Note archived' });
                    };
                    updateRequest.onerror = (e) => reject(e.target.error);
                } else {
                    resolve({ success: false, error: 'Note not found or access denied' });
                }
            };
            
            getRequest.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// User-Specific Category Operations
function getCategories(userId = getCurrentUser()?.id) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!userId) {
                reject(new Error('User not authenticated'));
                return;
            }

            await initDatabase();
            
            const transaction = db.transaction(['categories'], 'readonly');
            const store = transaction.objectStore('categories');
            const request = store.getAll();
            
            request.onsuccess = function(event) {
                const allCategories = event.target.result;
                // Filter categories by current user
                const userCategories = allCategories.filter(cat => cat.user_id === userId);
                
                if (userCategories.length === 0) {
                    createUserDefaultCategories(userId).then(resolve).catch(reject);
                } else {
                    resolve(userCategories);
                }
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// Admin User Management Functions
function getAllUsers() {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readonly');
            const store = transaction.objectStore('users');
            const request = store.getAll();
            
            request.onsuccess = function(event) {
                const users = event.target.result;
                // Remove passwords for security before returning
                const usersWithoutPasswords = users.map(user => {
                    const { password, ...userWithoutPassword } = user;
                    return userWithoutPassword;
                });
                resolve(usersWithoutPasswords);
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function deleteUser(userId) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                resolve({ success: false, error: 'Admin privileges required' });
                return;
            }
            
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readwrite');
            const store = transaction.objectStore('users');
            const request = store.delete(userId);
            
            request.onsuccess = function(event) {
                resolve({ success: true, message: 'User deleted successfully' });
            };
            
            request.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function updateUser(userId, userData) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                resolve({ success: false, error: 'Admin privileges required' });
                return;
            }
            
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readwrite');
            const store = transaction.objectStore('users');
            
            // First get the existing user
            const getRequest = store.get(userId);
            
            getRequest.onsuccess = function(event) {
                const existingUser = event.target.result;
                
                if (!existingUser) {
                    resolve({ success: false, error: 'User not found' });
                    return;
                }
                
                // Update user data (keep password if not provided)
                const updatedUser = {
                    ...existingUser,
                    ...userData,
                    id: userId // Ensure ID doesn't change
                };
                
                const updateRequest = store.put(updatedUser);
                updateRequest.onsuccess = () => {
                    const { password, ...userWithoutPassword } = updatedUser;
                    resolve({ success: true, user: userWithoutPassword });
                };
                updateRequest.onerror = (e) => reject(e.target.error);
            };
            
            getRequest.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

function createUserByAdmin(userData) {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                resolve({ success: false, error: 'Admin privileges required' });
                return;
            }
            
            await initDatabase();
            
            const transaction = db.transaction(['users'], 'readwrite');
            const store = transaction.objectStore('users');
            
            // Check if user already exists
            const emailIndex = store.index('email');
            const checkRequest = emailIndex.get(userData.email);
            
            checkRequest.onsuccess = function(event) {
                const existingUser = event.target.result;
                
                if (existingUser) {
                    resolve({ success: false, error: 'User with this email already exists' });
                    return;
                }
                
                // Create new user
                const newUser = {
                    id: 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    email: userData.email,
                    password: userData.password || 'temp123', // Default password
                    name: userData.name,
                    created_at: new Date().toISOString(),
                    last_login: null,
                    is_active: true
                };
                
                const addRequest = store.add(newUser);
                addRequest.onsuccess = () => {
                    const { password, ...userWithoutPassword } = newUser;
                    resolve({ success: true, user: userWithoutPassword });
                };
                addRequest.onerror = (e) => reject(e.target.error);
            };
            
            checkRequest.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// Admin Dashboard Functions
function getAdminStats() {
    return new Promise(async (resolve, reject) => {
        try {
            if (!getAdminSession()) {
                reject(new Error('Admin access required'));
                return;
            }

            await initDatabase();
            
            const [allNotes, categories, users] = await Promise.all([
                getAllNotesAdmin(),
                getCategories(),
                getAllUsers()
            ]);
            
            const stats = {
                totalNotes: allNotes.length,
                activeNotes: allNotes.filter(note => !note.archived).length,
                archivedNotes: allNotes.filter(note => note.archived).length,
                favoriteNotes: allNotes.filter(note => note.is_favorite).length,
                totalCategories: categories.length,
                totalUsers: users.length,
                recentNotes: allNotes
                    .filter(note => !note.archived)
                    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
                    .slice(0, 5)
            };
            
            resolve(stats);
        } catch (error) {
            reject(error);
        }
    });
}

// Data migration function (run once)
function migrateExistingData() {
    return new Promise(async (resolve, reject) => {
        try {
            await initDatabase();
            
            const transaction = db.transaction(['notes', 'categories'], 'readwrite');
            const notesStore = transaction.objectStore('notes');
            const categoriesStore = transaction.objectStore('categories');
            
            // Get all existing notes and assign to demo user
            const notesRequest = notesStore.getAll();
            const categoriesRequest = categoriesStore.getAll();
            
            notesRequest.onsuccess = function() {
                const notes = notesRequest.result;
                notes.forEach(note => {
                    if (!note.user_id) {
                        note.user_id = 'default_user'; // Assign to demo user
                        notesStore.put(note);
                    }
                });
            };
            
            categoriesRequest.onsuccess = function() {
                const categories = categoriesRequest.result;
                categories.forEach(category => {
                    if (!category.user_id) {
                        category.user_id = 'default_user'; // Assign to demo user
                        categoriesStore.put(category);
                    }
                });
            };
            
            transaction.oncomplete = function() {
                console.log('Data migration completed');
                resolve();
            };
            
            transaction.onerror = function(event) {
                reject(event.target.error);
            };
            
        } catch (error) {
            reject(error);
        }
    });
}

// Initialize database and create default accounts
initDatabase().then(() => {
    initAdmin().catch(console.error);
    initUsers().catch(console.error);
}).catch(console.error);