import { useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { api, ApiError, checkHealth, onSessionExpired, Provider, Session, User } from "./src/api";
import {
  Access,
  Detail,
  Explore,
  NewRequest,
  Profile,
  Requests,
} from "./src/screens";
import { Button, Notice, colors, s } from "./src/ui";
import { ProviderHome } from "./src/provider-home";
import { Information } from './src/information';
const SESSION_KEY = "fixgo.session.token";
type Tab = "explore" | "home" | "requests" | "profile" | "information";
type Route =
  | { kind: "new"; provider: Provider }
  | { kind: "detail"; id: number }
  | null;
// Native tokens stay in Keychain/Keystore. Web previews use memory only.
async function saveToken(token: string | null) {
  if (Platform.OS === "web") return;
  if (token) await SecureStore.setItemAsync(SESSION_KEY, token);
  else await SecureStore.deleteItemAsync(SESSION_KEY);
}
function MobileApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [publicInfo, setPublicInfo] = useState(false);
  const [tab, setTab] = useState<Tab>("explore");
  const [route, setRoute] = useState<Route>(null);
  const scroll = useRef<import('react-native').ScrollViewInstance>(null);
  useEffect(() => onSessionExpired(token => {
    if (token !== session?.token) return;
    setSession(null);
    setRoute(null);
    setError("Tu sesión terminó. Vuelve a ingresar para continuar.");
    void saveToken(null).catch(() => { /* Local session is already closed. */ });
  }), [session?.token]);
  async function clearSession() {
    await saveToken(null);
    setSession(null);
    setRoute(null);
  }
  async function run(job: () => Promise<void>) {
    // Lock synchronously: a quick double tap cannot create duplicate requests.
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        try {
          await clearSession();
        } catch {
          setSession(null);
        }
      }
      setError(
        e instanceof Error ? e.message : "No se pudo completar la acción.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void (async () => {
      try {
        const token =
          Platform.OS === "web"
            ? null
            : await SecureStore.getItemAsync(SESSION_KEY);
        if (token) {
          const user = await api<User>("auth/me/", token);
          setSession({ token, user });
          setTab(user.role === "CLIENT" ? "explore" : "home");
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          try { await saveToken(null); } catch { /* Session remains closed if secure storage is unavailable. */ }
        }
        setError(
          e instanceof Error ? e.message : "No se pudo recuperar la sesión.",
        );
      } finally {
        setBooting(false);
      }
    })();
  }, []);
  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (busy) return true;
      if (route) {
        setRoute(null);
        return true;
      }
      return false;
    });
    return () => handler.remove();
  }, [route, busy]);
  useEffect(() => {
    if (error) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [error]);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [route, tab, session?.user.id]);
  async function onSession(value: Session, submittedProvider = false) {
    await saveToken(value.token);
    setSession(value);
    setTab(submittedProvider ? "profile" : value.user.role === "CLIENT" ? "explore" : "home");
    setRoute(null);
  }
  const open = (id: number) => {
    setTab("requests");
    setRoute({ kind: "detail", id });
  };
  const tabs: { id: Tab; label: string; mark: string }[] = [
    ...(session?.user.role === "CLIENT"
      ? [{ id: "explore" as Tab, label: "Explorar", mark: "⌕" }]
      : [{ id: "home" as Tab, label: "Inicio", mark: "⌂" }]),
    { id: "requests", label: "Solicitudes", mark: "≡" },
    { id: "profile", label: "Mi perfil", mark: "○" },
    { id: "information", label: "Información", mark: "i" },
  ];
  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="dark" />
      <View
        style={{
          paddingHorizontal: 22,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderColor: colors.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          columnGap: 12,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{ color: colors.ink, fontWeight: "900", fontSize: 25, flexShrink: 0 }}
        >
          FIX<Text style={{ color: "#B67800" }}>&</Text>GO
        </Text>
        <Text style={[s.label, { flexShrink: 1, textAlign: "right" }]}>
          {session ? "Santiago, Chile" : "Hecho para tu hogar"}
        </Text>
      </View>
      {booting ? (
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            gap: 12,
          }}
        >
          <ActivityIndicator color={colors.ink} />
          <Text style={s.body}>Preparando tu sesión…</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={session && tab === "explore" && !route ? {flexGrow:1} : s.content}
          >
            {route && (
              <Button
                secondary
                disabled={busy}
                label="‹ Volver"
                onPress={() => {
                  setRoute(null);
                  setError("");
                }}
              />
            )}
            {!!error && <Notice message={error} onDismiss={() => setError("")} />}
            {busy && (
              <ActivityIndicator
                accessibilityLabel="Cargando"
                color={colors.ink}
              />
            )}
            {!session ? (
              <>
                <Access run={run} busy={busy} onSession={onSession} />
                <Button secondary label={publicInfo ? 'Ocultar información del MVP' : 'Información, condiciones y privacidad'} onPress={() => setPublicInfo(!publicInfo)}/>
                {publicInfo && <Information/>}
                <Button
                  secondary
                  busy={busy}
                  label="Comprobar conexión"
                  onPress={() =>
                    void run(async () => {
                      setConnected(false);
                      await checkHealth();
                      setConnected(true);
                    })
                  }
                />
                {connected && (
                  <Notice tone="success" title="Conexión disponible" message="Ya puedes ingresar y gestionar tus servicios."/>
                )}
              </>
            ) : route?.kind === "new" ? (
              <NewRequest
                provider={route.provider}
                session={session}
                run={run}
                busy={busy}
                onCreated={open}
              />
            ) : route?.kind === "detail" ? (
              <Detail
                key={route.id}
                id={route.id}
                session={session}
                run={run}
                busy={busy}
              />
            ) : tab === "explore" ? (
              <Explore
                session={session}
                run={run}
                busy={busy}
                onChoose={(provider) => setRoute({ kind: "new", provider })}
              />
            ) : tab === "information" ? (
              <Information/>
            ) : tab === "home" ? (
              <ProviderHome session={session} run={run} busy={busy} onOpen={open}/>
            ) : tab === "requests" ? (
              <Requests session={session} run={run} busy={busy} onOpen={open} />
            ) : (
              <Profile
                session={session}
                run={run}
                busy={busy}
                onUser={(user) => setSession(current => current ? {...current, user} : current)}
                logout={() =>
                  void run(async () => {
                    try {
                      await api("auth/logout/", session.token, "POST");
                    } finally {
                      // Salir localmente incluso sin red; el token remoto expira a las 24 h.
                      await clearSession();
                    }
                  })
                }
              />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      {session && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityLabel="Navegación principal"
          style={{
            flexGrow: 0,
            backgroundColor: "white",
            borderTopWidth: 1,
            borderColor: colors.border,
          }}
          contentContainerStyle={{ paddingVertical: 8, flexDirection: "row" }}
        >
          {tabs.map((t) => (
            <Pressable
              key={t.id}
              disabled={busy}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id, disabled: busy }}
              onPress={() => {
                setTab(t.id);
                setRoute(null);
                setError("");
              }}
              style={{
                minWidth: 84,
                alignItems: "center",
                padding: 10,
                gap: 3,
                opacity: busy ? 0.5 : 1,
              }}
            >
              <Text
                style={{
                  color: tab === t.id ? colors.ink : colors.muted,
                  fontWeight: "700",
                  fontSize: 22,
                }}
              >
                {t.mark}
              </Text>
              <Text
                style={{
                  color: tab === t.id ? colors.ink : colors.muted,
                  fontSize: 12,
                  fontWeight: tab === t.id ? "800" : "400",
                  textAlign: "center",
                }}
              >
                {t.label}
              </Text>
              {tab === t.id && (
                <View
                  style={{
                    width: 20,
                    height: 3,
                    backgroundColor: colors.yellow,
                    borderRadius: 2,
                  }}
                />
              )}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <MobileApp />
    </SafeAreaProvider>
  );
}
