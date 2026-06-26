'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import AddGroupMembersModal from '@/components/chat/AddGroupMembersModal'

type ParticipantRow = {
  user_id: string
  joined_at?: string | null
  is_admin?: boolean
}

type MemberProfile = {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
}

type GroupMember = {
  id: string
  username: string
  displayName: string
  avatarUrl: string | null
  joinedAt: string | null
  isAdmin: boolean
}

export default function GroupInfoModal({
  conversationId,
  currentUserId,
  groupName,
  onClose,
  onMembersChanged,
}: {
  conversationId: string
  currentUserId: string
  groupName?: string | null
  onClose: () => void
  onMembersChanged?: () => void
}) {
  const [members, setMembers] = useState<GroupMember[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddMembersModal, setShowAddMembersModal] = useState(false)
  const supabase = useMemo(() => createClient(), [])

  const loadMembers = useCallback(async () => {
    setLoading(true)
    try {
      const { data: participants, error } = await supabase
        .rpc('get_conversation_participants_secure', { conv_id: conversationId })

      if (error || !participants) {
        setMembers([])
        return
      }

      const rows = (participants as ParticipantRow[]) || []
      const userIds = rows.map((row) => row.user_id)

      if (userIds.length === 0) {
        setMembers([])
        return
      }

      const { data: profiles, error: profilesError } = await supabase
        .from('public_profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', userIds)

      if (profilesError || !profiles) {
        setMembers([])
        return
      }

      const profileById = new Map(
        (profiles as MemberProfile[]).map((profile) => [profile.id, profile])
      )

      const mappedMembers = rows
        .map((row) => {
          const profile = profileById.get(row.user_id)
          if (!profile) {
            return null
          }

          return {
            id: profile.id,
            username: profile.username,
            displayName: profile.display_name,
            avatarUrl: profile.avatar_url ?? null,
            joinedAt: row.joined_at || null,
            isAdmin: !!row.is_admin,
          } satisfies GroupMember
        })
        .filter((member): member is GroupMember => member !== null)

      setMembers(mappedMembers)
    } finally {
      setLoading(false)
    }
  }, [conversationId, supabase])

  useEffect(() => {
    void loadMembers()
  }, [loadMembers])

  function formatJoinedDate(joinedAt?: string | null): string | null {
    if (!joinedAt) return null

    const joinedDate = new Date(joinedAt)
    if (Number.isNaN(joinedDate.getTime())) return null

    return joinedDate.toLocaleDateString()
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">{groupName || 'Group Chat'}</h2>
              <p className="text-sm text-gray-500">{members.length} members</p>
            </div>
            <button
              onClick={onClose}
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              Close
            </button>
          </div>

          <button
            onClick={() => setShowAddMembersModal(true)}
            className="mb-4 rounded-lg bg-azure px-3 py-2 text-sm text-white hover:bg-azure/90"
          >
            Add members
          </button>

          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <div className="py-6 text-center text-sm text-gray-500">Loading members...</div>
            ) : members.length === 0 ? (
              <div className="py-6 text-center text-sm text-gray-500">No members found</div>
            ) : (
              members.map((member) => {
                const joinedText = formatJoinedDate(member.joinedAt)
                return (
                  <div
                    key={member.id}
                    className="flex items-center gap-3 rounded-lg border border-gray-200 p-3"
                  >
                    {member.avatarUrl ? (
                      <Image
                        src={member.avatarUrl}
                        alt={member.displayName}
                        width={40}
                        height={40}
                        className="rounded-full object-cover"
                        style={{ width: 40, height: 40 }}
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-200 text-gray-700 font-medium">
                        {member.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{member.displayName}</div>
                      <div className="truncate text-sm text-gray-500">@{member.username}</div>
                      {joinedText && (
                        <div className="text-xs text-gray-400">Joined {joinedText}</div>
                      )}
                    </div>
                    {member.isAdmin && (
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">
                        Admin
                      </span>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {showAddMembersModal && (
        <AddGroupMembersModal
          conversationId={conversationId}
          currentUserId={currentUserId}
          onClose={() => setShowAddMembersModal(false)}
          onMembersAdded={() => {
            void loadMembers()
            onMembersChanged?.()
          }}
        />
      )}
    </>
  )
}
