import { NextRequest, NextResponse } from 'next/server';
import { letIn } from '../../../../lib/games/auth';
import { saveGroup } from '../../../../lib/games/groups';
import { GameError } from '../../../../lib/games/kit/store';
import { problem, requireSection } from '../../../../lib/accounts';
import { copyPeople } from '../../../../lib/games/people';
import { approveTv, ownerView, turnOff, turnOn } from '../../../../lib/games/sessions';

/** How things stand in every group. With `enter`, this device is let in to that group too, if its games are on. */
async function answer(req: NextRequest, enter?: string) {
  const view = await ownerView();
  const response = NextResponse.json(view, { headers: { 'Cache-Control': 'no-store' } });
  const pass = view.groups.find((group) => group.id === enter)?.pass;
  return pass ? letIn(req, response, pass) : response;
}

export async function GET(req: NextRequest) {
  return (await requireSection(req, 'games')) || answer(req);
}

/**
 * {type: 'on' | 'off', group} unlocks and locks a group's games. {type: 'enter', group} puts this
 * device in a group. {type: 'tv', id, group} lets a TV in to one. {type: 'add', name} and
 * {type: 'rename', group, name} make and name groups. {type: 'copy', people, group} puts people
 * from other groups in this one too.
 */
export async function POST(req: NextRequest) {
  const refused = await requireSection(req, 'games');
  if (refused) return refused;
  const body = await req.json().catch(() => null);
  try {
    if (body?.type === 'add') {
      await saveGroup(body.name);
      return answer(req);
    }
    const group = (await ownerView()).groups.find(({ id }) => id === body?.group);
    if (!group) return problem("There's no group like that.", 404);
    switch (body.type) {
      case 'on':
        await turnOn(group.id);
        return answer(req, group.id);
      case 'off':
        await turnOff(group.id);
        return answer(req);
      case 'enter':
        return group.on ? answer(req, group.id) : problem('Turn the games on first.', 409);
      case 'rename':
        await saveGroup(body.name, group.id);
        return answer(req);
      case 'tv':
        if (!group.on) return problem('Turn the games on first.', 409);
        if (typeof body.id !== 'string' || !(await approveTv(body.id, group.id))) {
          return problem('That TV stopped waiting. Get a new code on it and scan that.', 404);
        }
        return answer(req);
      case 'copy':
        if (!Array.isArray(body.people) || body.people.length > 200 || !body.people.every((id: unknown) => typeof id === 'string')) {
          return problem('Pick someone first.', 400);
        }
        await copyPeople(body.people, group.id);
        return answer(req);
      default:
        return problem('Unknown request.', 400);
    }
  } catch (error) {
    if (error instanceof GameError) return problem(error.message, error.status);
    throw error;
  }
}
