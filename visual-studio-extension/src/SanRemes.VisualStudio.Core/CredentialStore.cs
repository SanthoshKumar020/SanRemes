using System;
using System.Runtime.InteropServices;
using System.Text;

namespace SanRemes.VisualStudio.Core
{
    public interface IKeyStore
    {
        bool TryRead(string botId, out string key);
        bool TryWrite(string botId, string key);
        bool TryDelete(string botId);
    }

    public sealed class CredentialStore : IKeyStore
    {
        private const int CredTypeGeneric = 1;
        private const int CredPersistLocalMachine = 2;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct Credential
        {
            public int Flags;
            public int Type;
            public string TargetName;
            public string Comment;
            public long LastWritten;
            public int CredentialBlobSize;
            public IntPtr CredentialBlob;
            public int Persist;
            public int AttributeCount;
            public IntPtr Attributes;
            public string TargetAlias;
            public string UserName;
        }

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CredWriteW([In] ref Credential credential, int flags);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CredReadW(string targetName, int type, int flags, out IntPtr credential);

        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CredDeleteW(string targetName, int type, int flags);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern void CredFree(IntPtr credential);

        public static string KeyTarget(string botId)
        {
            return "SanRemes:bot-api-key:" + (botId ?? "");
        }

        public bool TryWrite(string botId, string key)
        {
            try
            {
                var bytes = Encoding.Unicode.GetBytes(key ?? "");
                var blob = Marshal.AllocCoTaskMem(bytes.Length);
                Marshal.Copy(bytes, 0, blob, bytes.Length);
                try
                {
                    var credential = new Credential
                    {
                        Type = CredTypeGeneric,
                        TargetName = KeyTarget(botId),
                        CredentialBlobSize = bytes.Length,
                        CredentialBlob = blob,
                        Persist = CredPersistLocalMachine,
                        UserName = "sanremes-bot-api",
                    };
                    return CredWriteW(ref credential, 0);
                }
                finally
                {
                    Marshal.FreeCoTaskMem(blob);
                }
            }
            catch
            {
                return false;
            }
        }

        public bool TryRead(string botId, out string key)
        {
            key = null;
            IntPtr pointer;
            try
            {
                if (!CredReadW(KeyTarget(botId), CredTypeGeneric, 0, out pointer)) return false;
            }
            catch
            {
                return false;
            }
            try
            {
                var credential = Marshal.PtrToStructure<Credential>(pointer);
                if (credential.CredentialBlobSize <= 0 || credential.CredentialBlob == IntPtr.Zero) return false;
                var bytes = new byte[credential.CredentialBlobSize];
                Marshal.Copy(credential.CredentialBlob, bytes, 0, bytes.Length);
                key = Encoding.Unicode.GetString(bytes);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                CredFree(pointer);
            }
        }

        public bool TryDelete(string botId)
        {
            try
            {
                return CredDeleteW(KeyTarget(botId), CredTypeGeneric, 0);
            }
            catch
            {
                return false;
            }
        }
    }
}
