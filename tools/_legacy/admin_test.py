#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""管理员体系接口验收：账号播种 / 权限隔离 / 账号增删改 / 越权接管房间"""
import json
import urllib.error
import urllib.request

BASE = 'http://localhost:9381'
PASSED = []
FAILED = []


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8')
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {'message': raw}


def check(name, ok, extra=''):
    (PASSED if ok else FAILED).append(name)
    print(('PASS ' if ok else 'FAIL ') + name + (('  ' + str(extra)) if extra and not ok else ''))


def login(username, password):
    return call('POST', '/api/auth/login', {'username': username, 'password': password})


# ---------- 1. 五个管理员都能登录 ----------
admin_tokens = {}
for i in range(1, 6):
    name = 'admin%02d' % i
    status, body = login(name, 'bp123456')
    ok = status == 200 and body.get('user', {}).get('role') == 'admin'
    check('管理员 %s 可登录且角色为 admin' % name, ok, body)
    if ok:
        admin_tokens[name] = body['token']

token = admin_tokens.get('admin01', '')

# ---------- 2. 统计接口 ----------
status, body = call('GET', '/api/admin/stats', token=token)
check('管理员可读统计', status == 200 and body.get('admins', 0) >= 5, body)

# ---------- 3. 普通账号隔离 ----------
status, body = call('POST', '/api/auth/register', {'username': 'qa_user_1', 'password': '1234', 'teamName': '测试战队'})
user_token = body.get('token', '')
check('普通账号注册成功', status == 200 and bool(user_token), body)
check('普通账号不能读统计（403）', call('GET', '/api/admin/stats', token=user_token)[0] == 403)
check('普通账号不能建账号（403）',
      call('POST', '/api/admin/users', {'username': 'hack', 'password': '1234'}, user_token)[0] == 403)
check('未登录读统计（401）', call('GET', '/api/admin/stats')[0] == 401)

# ---------- 4. 新建账号 ----------
status, body = call('POST', '/api/admin/users',
                    {'username': 'qa_staff', 'password': 'staff1234', 'title': '裁判', 'teamName': '裁判组', 'role': 'admin'},
                    token)
check('管理员可新建管理员账号', status == 200 and body.get('user', {}).get('role') == 'admin', body)
staff_id = body.get('user', {}).get('id')
status, body = login('qa_staff', 'staff1234')
check('新建账号可登录', status == 200 and body.get('user', {}).get('username') == 'qa_staff', body)

# ---------- 5. 改角色 ----------
status, body = call('PATCH', '/api/admin/users/' + staff_id, {'role': 'user'}, token)
check('降为普通账号生效', status == 200 and body.get('user', {}).get('role') == 'user', body)
status, body = call('GET', '/api/admin/stats', token=login('qa_staff', 'staff1234')[1].get('token', ''))
check('降级后立即失去管理权限（403）', status == 403, body)

# ---------- 6. 停用 / 启用 ----------
call('PATCH', '/api/admin/users/' + staff_id, {'disabled': True}, token)
status, body = login('qa_staff', 'staff1234')
check('停用后无法登录（403）', status == 403, body)
call('PATCH', '/api/admin/users/' + staff_id, {'disabled': False}, token)
check('启用后恢复登录', login('qa_staff', 'staff1234')[0] == 200)

# ---------- 7. 重置密码 ----------
call('PATCH', '/api/admin/users/' + staff_id, {'password': 'newpass5678'}, token)
check('旧密码失效', login('qa_staff', 'staff1234')[0] == 401)
check('新密码可登录', login('qa_staff', 'newpass5678')[0] == 200)

# ---------- 8. 自我保护 ----------
me_id = call('GET', '/api/auth/me', token=token)[1]['user']['id']
check('不能停用自己（400）', call('PATCH', '/api/admin/users/' + me_id, {'disabled': True}, token)[0] == 400)
check('不能降级自己（400）', call('PATCH', '/api/admin/users/' + me_id, {'role': 'user'}, token)[0] == 400)
check('不能删除自己（400）', call('DELETE', '/api/admin/users/' + me_id, token=token)[0] == 400)

# ---------- 9. 越权接管他人房间 ----------
status, body = call('GET', '/api/rooms', token=user_token)
room = body.get('rooms', [])[0] if body.get('rooms') else None
check('普通账号有体验房间', bool(room), body)
if room:
    status, body = call('POST', '/api/rooms/code/%s/state' % room['code'],
                        {'live': {'scene': 'lineup'}}, token)
    check('管理员可推送他人房间状态', status == 200, body)
    status, body = call('POST', '/api/rooms/code/%s/state' % room['code'],
                        {'live': {'scene': 'bp'}}, user_token)
    check('房主本人仍可推送', status == 200, body)
    status, body = call('GET', '/api/admin/rooms', token=token)
    check('管理员可列出全部房间', status == 200 and len(body.get('rooms', [])) >= 1, body)

# ---------- 10. 删除账号并级联清理 ----------
status, body = call('DELETE', '/api/admin/users/' + staff_id, token=token)
check('删除账号成功', status == 200, body)
check('删除后无法登录', login('qa_staff', 'newpass5678')[0] == 401)

# ---------- 11. 赛事列表 ----------
status, body = call('GET', '/api/admin/leagues', token=token)
check('管理员可列出全部赛事', status == 200 and isinstance(body.get('leagues'), list), body)

print()
print('通过 %d / %d' % (len(PASSED), len(PASSED) + len(FAILED)))
if FAILED:
    print('失败项：' + '、'.join(FAILED))
    raise SystemExit(1)
